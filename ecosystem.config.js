module.exports = {
  apps: [
    {
      name: "luco",
      script: "./luco.js",
      watch: true,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production"
      }
    }
  ]
}
