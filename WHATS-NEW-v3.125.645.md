# v3.125.645

- Home: when the stock sheet does not answer (cold start after a deploy, slow Google read), the stock cards no longer show "0". They show "Stock data is loading…", retry automatically (up to 6 times) and repaint when the data arrives. A "Retry now" button is also there. Low-stock alerts are not computed from empty data.
- Smart Notification Center: Dispatch Priority no longer counts every agent as High when stock is missing. It shows "Waiting for stock data" and retries automatically.
- Tag Needs Agents: the saved list is never built or saved while a stock sheet is empty.
