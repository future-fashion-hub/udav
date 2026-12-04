import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { test } from "node:test";
import decodeQr from "jsqr";

registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith(".ts") && /^\.\/[^.]+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { roomQr, scannedRoomCode } = await import("../native/room-qr.ts");
const { avatarValidation, saveOnlineProfile } = await import("../native/profile-upload.ts");
const { createRealtimeApi } = await import("../native/realtime-api.ts");

test("the displayed QR decodes to the same join code as the manual input", () => {
  const { path, size } = roomQr("ABC234");
  const moduleSize = 5;
  const pixels = size * moduleSize;
  const rgba = new Uint8ClampedArray(pixels * pixels * 4).fill(255);
  for (const [, column, row] of path.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    const left = Number(column) * moduleSize;
    const top = Number(row) * moduleSize;
    for (let y = top; y < top + moduleSize; y++) {
      for (let x = left; x < left + moduleSize; x++) rgba.fill(0, (y * pixels + x) * 4, (y * pixels + x) * 4 + 3);
    }
  }
  assert.equal(scannedRoomCode(decodeQr(rgba, pixels, pixels).data), "ABC234");
  assert.equal(scannedRoomCode(" abc234 "), "ABC234");
  for (const value of ["ABC123", "X-ABC234", "https://site.test/?code=ABC234"]) assert.equal(scannedRoomCode(value), undefined);
});

test("photo limits reject files before requesting a signed form", () => {
  assert.equal(avatarValidation("image/jpeg", 5 * 1024 * 1024, 2048, 2048), "");
  assert.ok(avatarValidation("image/gif", 1024));
  assert.ok(avatarValidation("image/webp", 5 * 1024 * 1024 + 1));
  assert.ok(avatarValidation("image/png", 1024, 2049, 500));
});

test("upload retries an expired form, confirms once and re-reads version before retrying PATCH", async t => {
  const origin = "https://api.test";
  const storageUrl = "https://storage.test/tmp";
  const previous = { name: "Игрок", bio: "Старое описание", avatar: 0, status: 0 };
  const file = new File([new Uint8Array([0, 1, 2])], "fixture.png", { type: "image/png" });
  let savedSession = null;
  let profile = { id: "user", name: previous.name, bio: previous.bio, avatarAssetId: null, statusId: null, version: 3, rating: 1000 };
  let forms = 0;
  let uploads = 0;
  let confirms = 0;
  const patches = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, storageUrl);
    assert.equal(options.method, "POST");
    assert.equal(options.credentials, "omit");
    assert.equal(options.headers, undefined);
    assert.deepEqual([...options.body.keys()], ["key", "policy", "file"]);
    assert.equal(options.body.get("file").name, "fixture.png");
    uploads++;
    return uploads === 1 ? new Response("ExpiredToken", { status: 403 }) : new Response(null, { status: 204 });
  });

  const api = createRealtimeApi({
    origin, platform: "web", uuid: randomUUID,
    sessionStorage: { read: async () => savedSession, write: async value => { savedSession = value; } },
    async request(url, options) {
      const path = new URL(url).pathname;
      if (path === "/v1/auth/refresh") return Response.json({ error: { code: "INVALID_REFRESH_TOKEN" } }, { status: 401 });
      if (path === "/v1/auth/guest") return Response.json({ userId: profile.id, name: profile.name, rating: profile.rating,
        accessToken: "fixture-access-token", accessExpiresAt: new Date(Date.now() + 120000).toISOString() }, { status: 201 });
      assert.equal(options.headers.Authorization, "Bearer fixture-access-token");
      if (path === "/v1/me/avatar-uploads") {
        assert.deepEqual(JSON.parse(options.body), { contentType: "image/png", sizeBytes: 3 });
        forms++;
        return Response.json({ url: storageUrl, uploadId: `upload-${forms}`, fields: { key: `file-${forms}`, policy: "fixture" },
          expiresAt: new Date(Date.now() + 600000).toISOString() }, { status: 201 });
      }
      if (path.endsWith("/confirm")) {
        assert.equal(path, "/v1/me/avatar-uploads/upload-2/confirm");
        confirms++;
        return Response.json({ assetId: "confirmed-photo" });
      }
      assert.equal(path, "/v1/me");
      if (options.method === "GET") return Response.json(profile);
      const { version, ...changes } = JSON.parse(options.body);
      patches.push({ version, ...changes });
      if (patches.length === 1) {
        profile = { ...profile, bio: "Обновлено на другом устройстве", version: 4 };
        return Response.json({ error: { code: "PROFILE_VERSION_CONFLICT" } }, { status: 409 });
      }
      assert.equal(version, profile.version);
      profile = { ...profile, ...changes, version: version + 1, avatarUrl: changes.avatarAssetId ? "/v1/avatars/confirmed-photo" : undefined };
      return Response.json(profile);
    },
  });

  const { settings } = await saveOnlineProfile(api, { ...previous, name: " Новое имя " }, previous, {
    contentType: file.type, sizeBytes: file.size, preview: "blob:fixture", appendFile: data => data.append("file", file),
  });
  assert.equal(forms, 2);
  assert.equal(uploads, 2);
  assert.equal(confirms, 1);
  assert.deepEqual(patches, [3, 4].map(version => ({ version, name: "Новое имя", avatarAssetId: "confirmed-photo" })));
  assert.equal(settings.avatarUrl, `${origin}/v1/avatars/confirmed-photo`);
  assert.equal(settings.bio, "Обновлено на другом устройстве");
  const reset = await saveOnlineProfile(api, { ...settings, avatarAssetId: null, avatarUrl: undefined }, settings);
  assert.deepEqual(patches.at(-1), { version: 5, avatarAssetId: null });
  assert.equal(reset.settings.avatarUrl, undefined);
});
