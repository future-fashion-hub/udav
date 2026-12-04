import { useId, type CSSProperties } from "react";
import { Icon } from "@mdi/react";
import { mdiCardsOutline, mdiCellphone, mdiTimerOutline } from "@mdi/js";
import { formatBattleDelta } from "../native/mini-battle";
import { arenaArt, resultArt, sourceHeight, sourceWidth, type Rect } from "../native/mini-art";
import {
  burstHeight, burstLimeMatrix, burstWidth, onlineDigits, onlineInk, ringColors, seatColors, type OnlinePlayer,
} from "../native/online-presentation";
import type { OnlineView } from "../native/use-realtime-battle";
import { profileAvatars } from "../native/profile-options";
import { resolveAvatarUrl } from "../native/profile-upload";

export const onlineAsset = (name: string) => `/assets/udav/${name}.png?v=11`;
export const onlineGameIcon = { shake: mdiCellphone, reaction: mdiTimerOutline, memory: mdiCardsOutline };

export function OnlineWave({ light = false }: { light?: boolean }) {
  return <span className={`online-wave${light ? " online-wave-light" : ""}`} aria-hidden="true">
    <ArtCrop sheet="mini-picker-art" rect={light ? [425, 992, 272, 28] : resultArt.backWave} />
  </span>;
}

function Avatar({ player, avatar, size }: { player: OnlinePlayer; avatar: string; size: string }) {
  const builtIn = profileAvatars.find(option => option.assetId === player.avatarAssetId);
  const source = player.local ? avatar : resolveAvatarUrl(player.avatarUrl, window.location.origin) ?? (builtIn && onlineAsset(builtIn.art));
  return <span aria-hidden="true" className="online-avatar"
    style={{ "--avatar-size": size, backgroundColor: seatColors[player.seat % seatColors.length] } as CSSProperties}>
    {source ? <img key={source} src={source} alt="" onError={event => { event.currentTarget.hidden = true; }} /> : null}
    {player.initial}
  </span>;
}

export function OnlineHeader({ avatar, rating, onHome, onRank, onProfile }: {
  avatar: string; rating: number; onHome: () => void; onRank: () => void; onProfile: () => void;
}) {
  return <header className="online-identity">
    <button className="online-brand" aria-label="На главную" onClick={onHome}><img src={onlineAsset("logo")} alt="УДАВ" /></button>
    <button className="online-rating" onClick={onRank} aria-label={`${rating} очков, рейтинг`}>{rating.toLocaleString("ru")} очков</button>
    <button className="online-profile" aria-label="Профиль" onClick={onProfile}><img src={avatar} alt="" /></button>
  </header>;
}

export function OnlineLobby({ view, avatar, sensorBusy, onReady, onCode, onReconnect }: {
  view: OnlineView; avatar: string; sensorBusy: boolean; onReady: () => void; onCode?: () => void; onReconnect: () => void;
}) {
  const game = view.room?.game;
  if (!game) return null;
  const countdown = view.state?.phase === "countdown";
  const readyLabel = countdown ? view.lobbyStatus : view.you?.ready ? "Ты готов"
    : view.readyPending || sensorBusy ? "Подключаем…" : "Готов";
  return <>
    <div className="online-lobby-heading"><h1>Лобби</h1><OnlineWave /></div>
    <p className="online-room-banner"><Icon path={onlineGameIcon[game]} aria-hidden="true" />
      {view.gameName} · {view.players.length} из {view.capacity}</p>
    <ul className="online-lobby-rows" aria-label="Участники">
      {Array.from({ length: view.capacity }, (_, seat) => {
        const player = view.players[seat];
        if (!player) return <li className="online-room-row vacant" key={`vacant-${seat}`}>
          <span className="online-empty-seat" aria-hidden="true">+</span>Свободное место
        </li>;
        return <li className={`online-room-row${player.local ? " is-local" : ""}`} key={player.userId}>
          <Avatar player={player} avatar={avatar} size="min(13cqw, 52px)" />
          <div className="online-room-name"><b>{player.label}</b>{player.creator && <span>Создатель</span>}</div>
          <span className={`online-ready-pill${player.ready ? " is-ready" : ""}`}>
            {player.ready ? "Готов" : player.connected ? "Не готов" : "Не в сети"}
          </span>
        </li>;
      })}
    </ul>
    <div className="online-lobby-actions">
      <button className="online-button" onClick={onReady} disabled={!view.canReady || view.readyPending || sensorBusy}>{readyLabel}</button>
      {onCode && <button className="online-link online-room-code-link" onClick={onCode}>Код комнаты</button>}
      {(!view.connected || !!view.error) && <p className="online-note" role="status">{view.error || view.lobbyStatus}</p>}
      {!view.connected && !!view.error && <button className="online-link" onClick={onReconnect}>Подключиться снова</button>}
    </div>
  </>;
}

function ShakeGauge({ player, avatar, index }: { player: OnlinePlayer; avatar: string; index: number }) {
  const score = Math.max(0, Math.min(100, player.progress ?? 0));
  const percent = Math.round(score);
  return <li className={`online-gauge${player.eliminated ? " is-out" : ""}`}>
    <div className="online-dial" role="meter" aria-label={player.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
      <svg viewBox="0 0 122 122" aria-hidden="true">
        <circle cx="61" cy="61" r="59" stroke={onlineInk} strokeWidth="2.6" fill="none" />
        <circle cx="61" cy="61" r="43" stroke={onlineInk} strokeWidth="1.8" fill="none" />
        {score > 0 && <g transform="rotate(-90 61 61)">
          <circle cx="61" cy="61" r="51" pathLength="100" strokeDasharray={`${score} 100`} stroke={onlineInk} fill="none" strokeWidth="17" strokeLinecap="round" />
          <circle cx="61" cy="61" r="51" pathLength="100" strokeDasharray={`${score} 100`}
            stroke={ringColors[index % ringColors.length]} fill="none" strokeWidth="14.3" strokeLinecap="round" />
        </g>}
      </svg>
      <span className="online-percent" aria-hidden="true">{percent}%</span>
      <div className="online-dial-avatar"><Avatar player={player} avatar={avatar} size="45%" /></div>
      <img className="online-dial-marks" src={onlineAsset("shake-dial-marks")} alt="" draggable={false} />
    </div>
    <span className="online-gauge-label">
      <img src={onlineAsset("shake-nickname-marks")} alt="" draggable={false} />
      <b>{player.label}</b>
      <img src={onlineAsset("shake-nickname-marks")} alt="" draggable={false} />
    </span>
    {player.eliminated && <small>Выбыл</small>}
  </li>;
}

function Scoreboard({ view, avatar }: { view: OnlineView; avatar: string }) {
  return <ul className="online-scoreboard" aria-label="Счёт по раундам">
    {view.arenaPlayers.map(player => <li className={player.local ? "is-local" : undefined} key={player.userId}>
      <div className="online-scoreline"><Avatar player={player} avatar={avatar} size="min(10cqw, 42px)" />
        <b>{player.score ?? 0}</b></div>
      <b className="online-player-label">{player.label}</b>
    </li>)}
  </ul>;
}

function ArtCrop({ sheet, rect }: { sheet: string; rect: Rect }) {
  const [x, y, width, height] = rect;
  return <span aria-hidden="true" className="online-art-crop" style={{
    backgroundImage: `url(${onlineAsset(sheet)})`, backgroundSize: `${sourceWidth / width * 100}% ${sourceHeight / height * 100}%`,
    backgroundPosition: `${x / (sourceWidth - width) * 100}% ${y / (sourceHeight - height) * 100}%`,
  }} />;
}

export function OnlineArena({ view, avatar, onPress, onExit, onShake }: {
  view: OnlineView; avatar: string; onPress: (value?: number) => void; onExit: () => void; onShake?: () => void;
}) {
  const game = view.room?.game;
  const phase = view.state?.roundPhase;
  return <>
    <div className="online-arena-header"><h1>{view.gameName}</h1>
      <span>Раунд {view.round}/{view.roundTotal}</span></div>
    {game === "shake" ? <ul className="online-dials" aria-label="Прогресс игроков">
      {view.arenaPlayers.map((player, index) => <ShakeGauge key={player.userId} player={player} avatar={avatar} index={index} />)}
    </ul> : <>
      <Scoreboard view={view} avatar={avatar} />
      <div className="online-controls">
        <p className="online-arena-prompt" role="status">{view.instruction}</p>
        <div className="online-control-stage">
          {game === "reaction" ? <button className="online-reaction" aria-label="Жми!" data-waiting={phase === "wait"}
          disabled={view.controlsDisabled || (phase !== "wait" && phase !== "signal")} onPointerDown={event => {
            if (event.isPrimary && event.button === 0) onPress();
          }} onClick={event => { if (event.detail === 0) onPress(); }}>
          <ArtCrop sheet="mini-reaction-art" rect={arenaArt.reaction.target} />
        </button> : <div className="online-pads">
          {onlineDigits.map((digit, index) => <button key={digit} className={view.lit === digit ? "is-lit" : ""}
            aria-label={String(digit)} disabled={phase !== "input" || view.controlsDisabled} onClick={() => onPress(digit)}>
            {view.lit === digit ? digit : <ArtCrop sheet="mini-memory-art" rect={arenaArt.memory.pads[index]} />}
          </button>)}
          </div>}
        </div>
      </div>
    </>}
    <div className="online-arena-footer">
      {onShake && <button className="online-button online-bot-shake" onClick={onShake}>Тряси!</button>}
      {(!view.connected || !!view.error || view.you?.eliminated) && <p className="online-note" role="status">
        {view.error || (view.you?.eliminated ? "Ты выбыл из батла" : view.lobbyStatus)}</p>}
      <button className="online-link online-exit" onClick={onExit}>Выйти из батла</button>
    </div>
  </>;
}

function PointsBurst({ delta, won }: { delta: number; won: boolean }) {
  const id = useId();
  return <div className="online-burst" aria-label={`${formatBattleDelta(delta)} очков`}>
    <svg viewBox={`0 0 ${burstWidth} ${burstHeight}`} aria-hidden="true">
      <defs>
        <filter id={`${id}-lime`} colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values={burstLimeMatrix} /></filter>
        <clipPath id={`${id}-marks`}><rect x="1030" width="430" height="244" /></clipPath>
      </defs>
      <image href={onlineAsset("mini-defeat")} width={burstWidth} height={burstHeight} filter={won ? `url(#${id}-lime)` : undefined} />
      {won && <image href={onlineAsset("mini-defeat")} width={burstWidth} height={burstHeight} clipPath={`url(#${id}-marks)`} />}
    </svg>
    <b>{formatBattleDelta(delta)}<small>ОЧКОВ</small></b>
  </div>;
}

export function OnlineResults({ view, avatar, onReplay, onChoose }: {
  view: OnlineView; avatar: string; onReplay: () => void; onChoose: () => void;
}) {
  if (!view.final || !view.result) return null;
  return <>
    <p className="online-result-mode">{view.gameName}</p>
    <PointsBurst delta={view.final.delta} won={view.final.won} />
    {view.result.outcome !== "win" && <p className="online-result-notice">{view.result.outcome === "draw" ? "Ничья" : "Батл отменён"}</p>}
    <div className="online-results-head"><h1>Результаты</h1><span>{view.room?.game === "shake" ? "Прогресс" : "Раунды"}</span></div>
    <ol className="online-standings">
      {view.final.rows.map(({ player, rank, metric }) => <li key={player.userId} className={player.local ? "is-local" : undefined}>
        <span className="online-result-rank">{rank ?? "—"}</span><Avatar player={player} avatar={avatar} size="min(12cqw, 46px)" />
        <b className="online-player-label">{player.label}</b><b>{metric}</b>
      </li>)}
    </ol>
    <div className="online-result-actions">
      <button className="online-button" onClick={onReplay}>Ещё раз!</button>
      <button className="online-link" onClick={onChoose}>К выбору игры</button>
    </div>
  </>;
}
