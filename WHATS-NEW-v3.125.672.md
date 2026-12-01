# v3.125.672

- Home "Sheets — last data update": an import time such as "12/1/2026 09:10" was read as 12 January, so Tag Assignment showed "323 days ago" although the data arrived today. Some import logs are written as month/day (US style) and others as day/month. When a date can be read both ways, the card now takes the reading that is not in the future and is closest to now. This applies to every sheet on the card.
