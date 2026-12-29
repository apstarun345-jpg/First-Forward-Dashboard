# v3.125.1059 – The Mac site is up to date as soon as the Mac is on

- **After sleep:** the Mac site notices within two seconds that it was asleep, drops the readings that will never be answered (they blocked the queue to Google for minutes), waits for the internet and then reads all sheets and the GV stock again. If something fails it tries again by itself.
- **New rows first:** when EIR or StockDataa has a new day, only its end is read and the new figures are there at once. The whole tab follows behind it. A reading that is interrupted goes on where it stopped instead of starting again.
- **EIR was read again without need:** its rows are counted in two ways (100,263 and 99,429), and a change of the way looked like new data. Fixed.
- **Open pages** show new data within seconds on the Mac site and within about two minutes on Render, instead of at the next ten-minute turn. While the Mac catches up, the status line says "getting the newest data".
- **Home:** when yesterday's report has not come yet, "Last day", "Report till", expected and run rate use the last day that has data, instead of showing 0 and a wrong fall of 100%.
