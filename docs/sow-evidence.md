# SOW evidence (2026-12-02)

Contract: [`CC4ZL3I3IDG5BNBBH4XRRM2CWG6VZHJEND2SAHLCY7ISMUEWIG5TW524`](https://stellar.expert/explorer/testnet/contract/CC4ZL3I3IDG5BNBBH4XRRM2CWG6VZHJEND2SAHLCY7ISMUEWIG5TW524) on Stellar testnet.
Batch: `02-12-2026 KK-DEMO001` (farmer `KK-DEMO001`), final stage on chain SOLD. "Verified on Stellar": 8 steps and 2 documents match the contract.

## Setup: test staff with their roles on chain

| Call | Signed by | Result | Transaction |
|---|---|---|---|
| grant_role Collector → KK (GAJQ3T…) | Admin | Succeeded | [a6b20c0a3d…](https://stellar.expert/explorer/testnet/tx/a6b20c0a3dcc662826c90efb8fb4341ed718aaccb0d90a26492675af8d18d165) |
| grant_role Collector → DM (GBN7YH…) | Admin | Succeeded | [5642dad5a6…](https://stellar.expert/explorer/testnet/tx/5642dad5a67bdbd115a0acf1339dc36e4f19a485831d6599b8cc5fefd0832047) |
| grant_role Industry Manager → KK (GDJHAT…) | Admin | Succeeded | [69c384d63d…](https://stellar.expert/explorer/testnet/tx/69c384d63d552313053016e09840f605a0206e33752764d4ddf96aaef8f18ee0) |
| grant_role Store Keeper → KK (GBSR4J…) | Admin | Succeeded | [9c43b889bf…](https://stellar.expert/explorer/testnet/tx/9c43b889bfed1c8e3024f867d39e36517e03341e2aabcd18eea7f90efab0e00d) |
| grant_role Export Manager → UNION (GBFKUV…) | Admin | Succeeded | [daf6c96de7…](https://stellar.expert/explorer/testnet/tx/daf6c96de79a060d8a9d65ba0a604574154907935e21ef0524004ab36715f509) |

## Deliverable 1 · Invisible wallets funded by the faucet

_No Cavos wallet was funded in this database yet._

## Deliverable 2 · Proof 1: a farmer creates a batch

| Call | Signed by | Result | Transaction |
|---|---|---|---|
| register_farmer KK-DEMO001 (linked earlier) | Farmer agent | Succeeded | [942b41609b…](https://stellar.expert/explorer/testnet/tx/942b41609bd77e8e9961c6fb127af812a65d74683e0e1373a8e1a2492f8a538e) |
| record_consent (EUDR) | Farmer agent | Succeeded | [73514a31f9…](https://stellar.expert/explorer/testnet/tx/73514a31f98ff04e5d6c5d75810d83aa292deac96604f30b25bf97a6ea3095ab) |
| set_profile v1 | Farmer agent | Succeeded | [b996f30f1e…](https://stellar.expert/explorer/testnet/tx/b996f30f1e6ec9bd5da8e442bc98e0f4e13f4b21f079ce1760c9761047092b2e) |
| create_batch "02-12-2026 KK-DEMO001" (the farmer confirms the delivery) | Farmer agent | Succeeded | [c69628ab7d…](https://stellar.expert/explorer/testnet/tx/c69628ab7d6e64cf0732a3f97fac553cd4be1a477a22bbdc7f0b3d15db0d76e7) |

## Deliverable 2 · Proof 2: a Collector adds an authorized event

| Call | Signed by | Result | Transaction |
|---|---|---|---|
| record_reception "02-12-2026 KK-DEMO001": 44.75 kg + receipt hash | Collector KK | Succeeded | [9c7eb62ab3…](https://stellar.expert/explorer/testnet/tx/9c7eb62ab35fa0893e6e20c47991c62c0fd26c224b47bf09ff24961edaa691b9) |

## Deliverable 2 · Proof 3: unauthorized attempts rejected by the contract

| Call | Signed by | Result | Transaction |
|---|---|---|---|
| record_reception by a DM Collector on a KK batch → Error(Contract, #4) WRONG_ORGANIZATION | Collector DM | Rejected by the contract | [5cc89cba47…](https://stellar.expert/explorer/testnet/tx/5cc89cba471d01bb97712ba1744079d421550d913377ac62e5675757803b45af) |
| record_reception a second time on "02-12-2026 KK-DEMO001" → Error(Contract, #13) RECEPTION_ALREADY_RECORDED | Collector KK | Rejected by the contract | [e402ea97a2…](https://stellar.expert/explorer/testnet/tx/e402ea97a2c6de4089da278ef0870a41a5c7a65faa1999125b41b9b82335a902) |

## Deliverable 3 · Each role advances the batch and attaches documents

| Call | Signed by | Result | Transaction |
|---|---|---|---|
| advance_stage → WASHING | Industry Manager | Succeeded | [3069dc96d8…](https://stellar.expert/explorer/testnet/tx/3069dc96d85735ae07ba3f15692a2c8aa1210081738f81a4743a9ce610f1d2bb) |
| advance_stage → DRYING | Industry Manager | Succeeded | [ad7add8552…](https://stellar.expert/explorer/testnet/tx/ad7add85520af86c019cd787435cd088bc57375745754509846dc45edb063154) |
| advance_stage → STORAGE | Store Keeper | Succeeded | [273dad3cd7…](https://stellar.expert/explorer/testnet/tx/273dad3cd711f41ec7daa2a523d41af013d8e096534a1b78f1a32a966e917dd0) |
| advance_stage → IN_TRANSPORT_TO_UNION | Store Keeper | Succeeded | [ecf814f654…](https://stellar.expert/explorer/testnet/tx/ecf814f65420a5411cca37bbc432e50e10683399468f8221e607034820d7df72) |
| advance_stage → PREPARED_WITH_EXPORTABLE_BAG | Export Manager | Succeeded | [ca9739465f…](https://stellar.expert/explorer/testnet/tx/ca9739465f0ac76374b84508ce285ad2aa85068dd8674a90a2a5903e14c3aa55) |
| advance_stage → SOLD | Export Manager | Succeeded | [c29d7545a9…](https://stellar.expert/explorer/testnet/tx/c29d7545a985e159a808009e25b780f3b9ec083dcabda9dba886ddaff73327be) |
| attach_document washing-report.pdf (55366fda10…) | Industry Manager | Succeeded | [b228d5285f…](https://stellar.expert/explorer/testnet/tx/b228d5285fb110356c1af6297aa14171b57a2d0cfac36f4a4acf6c6bae596a0d) |
| attach_document sale-contract.pdf (f2c3478615…) | Export Manager | Succeeded | [01c054121d…](https://stellar.expert/explorer/testnet/tx/01c054121dde6b55e7985b1779638d577bcc50db6c0b7d0ddae8578182c55533) |

## How it was produced

`npm run sow:evidence` (backend), against Stellar testnet. Farmer steps go through the VoiceLedger integration API, signed like the VoiceLedger bot, and the farmer-agent wallet signs them on chain. Staff sign with their own wallet, the way the web app signs with Cavos, and the backend pays the fee (fee-bump). The rejected attempts were sent without simulation, so the contract itself rejects them on chain; the backend API refuses them first. The contract tests (`cargo test` in `contracts/`) and the API permission tests (`npm test` in `backend/`) run in CI.
