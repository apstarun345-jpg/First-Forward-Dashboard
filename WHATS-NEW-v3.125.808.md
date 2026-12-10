# What's new in v3.125.808

- Faster first load after a deploy: big Google answers are compressed for the cache with fast gzip, which was freezing the server for 10+ s when several arrived together.
