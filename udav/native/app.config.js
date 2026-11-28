module.exports = ({ config }) => {
  if (process.env.UDAV_ANDROID_SIDE_BY_SIDE !== "1") return config;
  return {
    ...config,
    name: "УДАВ Онлайн",
    android: { ...config.android, package: "com.udav.app.online" },
  };
};
