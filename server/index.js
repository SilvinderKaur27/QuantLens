const config = require("./config");
const { createApp } = require("./app");

const app = createApp();
app.listen(config.port, () => {
  console.log(`Express server is running at http://localhost:${config.port}.`);
  console.log(`Analytics service expected at ${config.analyticsUrl}`);
});
