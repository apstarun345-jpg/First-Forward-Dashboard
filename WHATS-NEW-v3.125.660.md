# v3.125.660

- Durable snapshots (EIR raw days, Google query cache, stock and others) are now written to the Google Sheet in batches of 40 chunks with a longer timeout, header last. Before this, big snapshots failed with "Apps Script storage timeout" and nothing new was saved.
