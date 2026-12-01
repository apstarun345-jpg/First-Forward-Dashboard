# v3.125.679

- Scroll no longer jumps back to the top:
  - When new data arrives in the background and the page refreshes itself, the reader now stays at the same scroll position. Before, every background refresh scrolled to the top.
  - The Home data table ("saved on the server") no longer rebuilds itself and the "When are tags issued" card every 8 seconds. It now updates only the table, only when something changed, and keeps its height while updating. It refreshes every 8 seconds only while a save is running, otherwise once a minute.
