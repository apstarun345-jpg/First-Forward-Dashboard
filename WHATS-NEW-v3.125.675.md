# v3.125.675

- Saving to the durable store: several saves at the same time (dispatch ledger, sheet answers, EIR days, stock index) fought for the Apps Script lock and failed with "Apps Script storage: busy, retry", even after Force save. All durable saves now run one at a time in a queue, and a save that meets "busy" waits and tries again (up to 5 times, with more retries per write) instead of failing.
- Personal links, team table: the list was cut at 80 agents. It now shows every agent of the team, including agents who hold stock but issued nothing last month or this month.
