import { FetchOptions, FetchResultV2, SimpleAdapter } from "../../adapters/types";
import { CHAIN } from "../../helpers/chains";
import { METRIC } from "../../helpers/metrics";
import ADDRESSES from "../../helpers/coreAssets.json";

// Fees never enter maker capital. The entry fee is taken from the taker's stake before the net joins
// vault_gross and stake_escrow. The profit fee is taken from the taker's winnings. withdrawMaker pays
// only free collateral from those lanes, so an outside maker cannot withdraw either fee.
// The earlier vault 0x0cbffe7b40b64d5fd04f1288f4c9fe0fc50e2f83 is in TVL only: it has no Open or Claimed events since 2026-12-01.
const VAULT = "0xf1461f93a1c20dea830153cb66222e98c87e8402";
const USDC = ADDRESSES.hyperliquid.USDC;

// Open(word0 = gross stake, word1 = entry fee). Claimed(word0 = profit, word1 = profit fee).
const OPEN_TOPIC = "0xdf58fe075e5bf8a9b02c86c9afff40b7d2be28abc9b29899bffb332af347bdf4";
const CLAIMED_TOPIC = "0xa6077357ec1b1cd8cca783b5eed821c913bd45f864094843650dc287807b6c81";

function word(data: string, index: number): bigint {
  const start = 2 + index * 64;
  const hex = data.slice(start, start + 64);
  if (hex.length !== 64) throw new Error(`Totalis RFQ log data is shorter than word ${index}`);
  return BigInt(`0x${hex}`);
}

const fetch = async (options: FetchOptions): Promise<FetchResultV2> => {
  const dailyVolume = options.createBalances();
  const dailyFees = options.createBalances();

  const [opens, claims] = await Promise.all([
    options.getLogs({ target: VAULT, topic: OPEN_TOPIC }),
    options.getLogs({ target: VAULT, topic: CLAIMED_TOPIC }),
  ]);

  for (const log of opens) {
    dailyVolume.add(USDC, word(log.data, 0));
    dailyFees.add(USDC, word(log.data, 1), METRIC.OPEN_CLOSE_FEES);
  }
  for (const log of claims) dailyFees.add(USDC, word(log.data, 1), METRIC.PERFORMANCE_FEES);

  return {
    dailyVolume,
    dailyFees,
    dailyUserFees: dailyFees.clone(),
    dailyRevenue: dailyFees.clone(),
    dailyProtocolRevenue: dailyFees.clone(),
  };
};

const methodology = {
  Volume: "Gross USDC stake on Totalis RFQ accepts, including the entry fee. One-leg and multi-leg positions both count. A claim is settlement and is not volume.",
  Fees: "Entry fee taken when an RFQ opens, plus the profit fee taken when winnings are claimed.",
  UserFees: "Entry fees and profit fees paid by the position holder.",
  Revenue: "Entry and profit fees, all retained by Totalis. Fees are held separately from maker capital and makers cannot withdraw them.",
  ProtocolRevenue: "Entry and profit fees, all retained by Totalis. Fees are held separately from maker capital and makers cannot withdraw them.",
};

const breakdownMethodology = {
  Fees: {
    [METRIC.OPEN_CLOSE_FEES]: "Fee taken from the stake when an RFQ position opens.",
    [METRIC.PERFORMANCE_FEES]: "Fee taken from profit when a winning position is claimed.",
  },
  UserFees: {
    [METRIC.OPEN_CLOSE_FEES]: "Entry fee paid by the position holder when an RFQ opens.",
    [METRIC.PERFORMANCE_FEES]: "Profit fee paid by the position holder when winnings are claimed.",
  },
  Revenue: {
    [METRIC.OPEN_CLOSE_FEES]: "Entry fee retained by Totalis.",
    [METRIC.PERFORMANCE_FEES]: "Profit fee retained by Totalis.",
  },
  ProtocolRevenue: {
    [METRIC.OPEN_CLOSE_FEES]: "Entry fee retained by Totalis.",
    [METRIC.PERFORMANCE_FEES]: "Profit fee retained by Totalis.",
  },
};

const adapter: SimpleAdapter = {
  version: 2,
  pullHourly: true,
  fetch,
  chains: [CHAIN.HYPERLIQUID],
  start: "2026-12-01",
  methodology,
  breakdownMethodology,
};

export default adapter;
