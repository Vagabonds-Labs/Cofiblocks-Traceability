/**
 * Sends contract calls that the contract must reject, WITHOUT simulating
 * them, so they land on chain as failed transactions with the contract's
 * error code (simulation would stop them before they are ever sent). Used by
 * the SOW evidence: the backend API refuses these calls first; sending them
 * straight to the network proves the contract enforces the rules on its own.
 */
import {
  Address,
  Contract,
  Keypair,
  Operation,
  rpc,
  SorobanDataBuilder,
  Transaction,
  TransactionBuilder,
  xdr,
} from '@stellar/stellar-sdk';

import { ContractFactory } from '@/lib/StellarContracts';
import { getExplorerBaseURL } from '@/services/onchain/OnChainEnvService';

const contracts = new ContractFactory();
const client = contracts.getClient();

export interface UnsimulatedResult {
  hash: string;
  status: string;
  contractError: number | null;
}

/** The Soroban data (footprint and resources) of a prepared transaction. */
export function sorobanDataOf(tx: Transaction): xdr.SorobanTransactionData {
  const envelope = tx.toEnvelope() as unknown as { type: string; value: { tx: { ext: { type: string; value: xdr.SorobanTransactionData } } } };
  if (envelope.type !== 'envelopeTypeTx' || envelope.value.tx.ext.type !== 'sorobanData') {
    throw new Error('Prepared transaction has no Soroban data');
  }
  return envelope.value.tx.ext.value;
}

/** Footprint keys a read touches, from simulating it. */
export async function footprintOf(method: string, args: xdr.ScVal[]): Promise<xdr.LedgerKey[]> {
  const contract = new Contract(contracts.getTraceabilityService().contractAddress);
  const tx = new TransactionBuilder(await client.rpc.getAccount(client.getServiceAddress()), {
    fee: '1000',
    networkPassphrase: client.networkPassphrase,
  })
    .addOperation(contract.call(method, ...args))
    .setTimeout(60)
    .build();
  const simulation = await client.rpc.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(simulation)) throw new Error(`simulate ${method}: ${simulation.error}`);
  return new SorobanDataBuilder(simulation.transactionData.build()).getReadOnly();
}

/**
 * Sends a contract call signed by `signer` without simulating it. The
 * footprint and resources come from a simulation of a valid call on the same
 * batch (`base`) plus `extraReadOnly`.
 */
export async function sendUnsimulated(
  signer: Keypair,
  method: string,
  args: xdr.ScVal[],
  base: xdr.SorobanTransactionData,
  extraReadOnly: xdr.LedgerKey[] = []
): Promise<UnsimulatedResult> {
  const contractId = contracts.getTraceabilityService().contractAddress;
  const invocation = new xdr.InvokeContractArgs({
    contractAddress: new Address(contractId).toScAddress(),
    functionName: method,
    args,
  });
  const auth = new xdr.SorobanAuthorizationEntry({
    credentials: xdr.SorobanCredentials.sorobanCredentialsSourceAccount(),
    rootInvocation: new xdr.SorobanAuthorizedInvocation({
      function: xdr.SorobanAuthorizedFunction.sorobanAuthorizedFunctionTypeContractFn(invocation),
      subInvocations: [],
    }),
  });

  const data = new SorobanDataBuilder(base);
  const seen = new Set(data.getReadOnly().concat(data.getReadWrite()).map((k) => k.toXDR('base64')));
  const readOnly = data.getReadOnly().concat(extraReadOnly.filter((k) => !seen.has(k.toXDR('base64'))));
  const resources = (base as unknown as { resources: { instructions: number; diskReadBytes: number; writeBytes: number } }).resources;
  const resourceFee = BigInt((base as unknown as { resourceFee: bigint | string }).resourceFee.toString()) * 2n + 100_000n;
  data
    .setReadOnly(readOnly)
    .setResources(Number(resources.instructions) * 2, Number(resources.diskReadBytes) * 2 + 2048, Number(resources.writeBytes))
    .setResourceFee(resourceFee);

  const tx = new TransactionBuilder(await client.rpc.getAccount(signer.publicKey()), {
    // Inclusion fee only: `build()` adds the Soroban resource fee itself.
    fee: '1000',
    networkPassphrase: client.networkPassphrase,
  })
    .addOperation(Operation.invokeHostFunction({ func: xdr.HostFunction.hostFunctionTypeInvokeContract(invocation), auth: [auth] }))
    .setSorobanData(data.build())
    .setTimeout(300)
    .build();
  tx.sign(signer);
  const envelope = contracts.getTxSubmitter().wrapInFeeBump(tx);
  const hash = Buffer.from(envelope.hash()).toString('hex');

  const sent = await client.rpc.sendTransaction(envelope);
  if (sent.status === 'ERROR') {
    throw new Error(`The network refused to include ${method} (it did not land): ${JSON.stringify(sent.errorResult)}`);
  }
  for (let i = 0; i < 45; i++) {
    const result = await client.rpc.getTransaction(hash);
    if (result.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
      const dump = JSON.stringify(result, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
      // The contract's error is in the diagnostic events: `{"error":{"contract":N}}`.
      const match = /"error":\{"contract":(\d+)\}/.exec(dump);
      return { hash, status: result.status, contractError: match ? Number(match[1]) : null };
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error(`${method} ${hash} was not confirmed in time`);
}

/** The attempt must have landed and failed with exactly this contract error. */
export function expectRejected(attempt: UnsimulatedResult, code: number) {
  if (attempt.status !== 'FAILED' || attempt.contractError !== code) {
    throw new Error(
      `Expected a failed transaction with Error(Contract, #${code}), got ${attempt.status} / #${attempt.contractError}: ${getExplorerBaseURL()}/tx/${attempt.hash}`
    );
  }
}
