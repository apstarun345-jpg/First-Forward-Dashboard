# v3.125.649

- Tag Needs Agents list: the durable save now retries up to 3 times and reports its result to the admin who rebuilds the list.
- After a restart the server retries loading the saved list every 30 seconds until it is back, instead of trying only once.
- A failed save is retried every 10 minutes in the background.
- The public needs endpoint now reports store status (saved / loaded / short error) so problems can be diagnosed in one request.
