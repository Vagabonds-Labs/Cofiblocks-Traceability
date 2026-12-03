# How to verify a batch

Every step of a batch is written to the `traceability` contract on Stellar: who made it, when, the stage, and the SHA-256 of the full record. The full record (notes, weights, who confirmed the delivery) stays off chain, in the cooperative's database. Comparing the two shows whether anything was changed after the fact.

## In the web app

Open a batch: its page compares every step and document in the database with what the contract holds.

- **Verified on Stellar:** every step's record hashes to the value on chain, and every document's SHA-256 is attached on chain.
- **Does not match Stellar:** some record was edited in the database after it was written on chain. The page shows which step.

Each step also links to its transaction on [Stellar Expert](https://stellar.expert/explorer/testnet).

## On your own, without trusting our backend

You need the [Stellar CLI](https://developers.stellar.org/docs/tools/cli) and the batch number, for example `02-12-2026 KK-DEMO001`.

**1. Read the batch from the contract:**

```bash
stellar contract invoke --network testnet --send no \
  --source-account <any funded account> \
  --id CC4ZL3I3IDG5BNBBH4XRRM2CWG6VZHJEND2SAHLCY7ISMUEWIG5TW524 \
  -- get_batch --id "02-12-2026 KK-DEMO001"
```

The answer has the farmer's pseudonymous ID, the cooperative and collection center (numeric IDs), the weight in grams, the receipt hash, the current stage, the `history` (stage, actor, timestamp and `data_hash` of each step) and the document hashes. Stages are numbers: 0 Delivered, 1 Received, 2 Washing, 3 Fermentation, 4 Drying, 5 Storage, 6 In transport to the union, 7 Prepared with exportable bag, 8 Sold.

**2. Recompute a step's hash.** Ask the cooperative for the step's record. Its hash is the SHA-256 of its *canonical JSON*: object keys sorted alphabetically, no whitespace. For example, with Node.js:

```js
const { createHash } = require('crypto');

const canonical = (v) =>
  Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v !== null && typeof v === 'object'
    ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
    : JSON.stringify(v);

const record = { /* the step's record */ };
console.log(createHash('sha256').update(canonical(record)).digest('hex'));
```

It must equal that step's `data_hash`. The backend uses the same function (`backend/src/utils/canonicalJson.ts`).

**3. Check a document.** Its SHA-256 (`shasum -a 256 file.pdf`) must be in the batch's `documents` on chain.

## What it proves, and what it does not

- It proves the records were not altered after being written on chain, and that each step was signed by an account that held the right role in the batch's cooperative at that moment. The contract refuses anything else.
- It does not prove the records were true when they were written: a wrong weight entered by the Collector is faithfully preserved. That is what the farmer's confirmation in the bot and the cooperative's own controls are for.
- Personal data (names, phone numbers, GPS points) never goes on chain. Only pseudonymous IDs and hashes do.
