# v3.125.637 — Tag Request: wrong agent ID and "Apna Payment" details

- Some agents carried the GV master ID (5845036, ApnaPayment's own account) as their ID. It was shown as the agent ID in the search list and then used to look up saved contacts, so the company's own name and address came back after selecting the agent.
- The master ID is now ignored as an agent ID: it is not shown, it never overwrites a real agent's stock, and contact lookups (form and server) skip it and search by the agent's name instead.
