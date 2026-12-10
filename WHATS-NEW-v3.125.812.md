# What's new in v3.125.812

- Rolled back the background compression of large Google answers from v3.125.810. On the free plan the compression shares the same small CPU allowance, so it starved the server instead of helping (one freeze lasted over 4 minutes and forced a restart). Large answers are packed the way they were before.
