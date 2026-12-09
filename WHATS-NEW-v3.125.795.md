# What's new in v3.125.795

- Deploy ke baad site purani dikhne ki dikkat (hard refresh se theek hoti thi): app ab apna build pehchanta hai aur naye version se mismatch hone par khud reload karta hai. Pehle ye check galat tha, isliye purana page kabhi naya version pakad nahi pata tha.
- Navigation par cached (purani) shell sirf tab, jab network 3.5 s se zyada slow ho (pehle 1.2 s tha, cold server par purani shell dikhti thi).
