# v3.125.872

- Home scroll fix: while the dashboard was still finishing its first load, each re-draw of the same page jumped back to the top, so scrolling seemed to do nothing. Re-drawing the same page now keeps your place; opening a different page (or clicking the current page's link again) still starts at the top.
