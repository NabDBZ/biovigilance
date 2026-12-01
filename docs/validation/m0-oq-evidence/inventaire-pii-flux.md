# Inventaire des renseignements personnels et des flux

REQ-M0-055 (Loi 25, art. 3.3). M0 fournit l'inventaire ; **M7 produit l'EFVP**, approuvée par le
responsable de la protection des renseignements personnels avant la mise en service.

L'inventaire des entités à champs PII (module, type, chemins, classe de conservation) est construit
par `buildPiiInventory` à partir des manifestes. Flux déclarés (`PII_FLOWS`) :

| Flux | Destination | Hors Québec | Pièces exigées avant la production |
|---|---|---|---|
| `hosting_quebec` | Azure Canada Est (Québec) | non | entente écrite |
| `backup_canada` | Sauvegarde Canada Centre (Toronto) | oui | EFVP, entente écrite |
| `pv_subcontractor` | Sous-traitant PV (Rusan, Inde) | oui | EFVP, entente écrite ; passe par `TransferGuard` |
| `authority_gateway` | Passerelle de soumission (Santé Canada, FDA) | oui | EFVP ; passe par `TransferGuard` |

Aucun transfert hors Québec n'est activé tant que l'EFVP et l'entente écrite ne sont pas déposées
(`release.go_live_allowed` faux).
