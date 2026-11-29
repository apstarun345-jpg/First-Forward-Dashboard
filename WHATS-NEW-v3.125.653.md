# v3.125.653

- Faster start after a deploy or restart: the warm Google-query cache is now saved to the durable snapshot right before the server shuts down, so the new instance starts warm instead of cold.
