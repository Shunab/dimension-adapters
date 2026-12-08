import { FetchOptions, FetchResultV2, SimpleAdapter } from "../../adapters/types";
import { CHAIN } from "../../helpers/chains";
import ADDRESSES from "../../helpers/coreAssets.json";

// RFQ positions live in the HyperEVM vault. Outcome singles are listed separately as totalis-outcome and are double-counted.
const VAULT = "0xf1461f93a1c20dea830153cb66222e98c87e8402";
const USDC = ADDRESSES.hyperliquid.USDC;

// Open(word0 = gross stake, word1 = entry fee). Claimed(word0 = profit, word1 = profit fee).
const OPEN_TOPIC = "0xdf58fe075e5bf8a9b02c86c9afff40b7d2be28abc9b29899bffb332af347bdf4";
const CLAIMED_TOPIC = "0xa6077357ec1b1cd8cca783b5eed821c913bd45f864094843650dc287807b6c81";

const ENTRY_FEES = "RFQ Entry Fees";
const PROFIT_FEES = "RFQ Profit Fees";
const ENTRY_FEES_TO_PROTOCOL = "RFQ Entry Fees To Protocol";
const PROFIT_FEES_TO_PROTOCOL = "RFQ Profit Fees To Protocol";

function word(data: string, index: number): bigint {
  const start = 2 + index * 64;
  const hex = data.slice(start, start + 64);
  if (hex.length !== 64) return 0n;
  return BigInt(`0x${hex}`);
}

const fetch = async (options: FetchOptions): Promise<FetchResultV2> => {
  const dailyVolume = options.createBalances();
  const dailyFees = options.createBalances();
  const dailyRevenue = options.createBalances();
  const dailyProtocolRevenue = options.createBalances();

  const [opens, claims] = await Promise.all([
    options.getLogs({ target: VAULT, topic: OPEN_TOPIC }),
    options.getLogs({ target: VAULT, topic: CLAIMED_TOPIC }),
  ]);

  for (const log of opens) {
    const stake = word(log.data, 0);
    const entryFee = word(log.data, 1);
    if (stake > 0n) dailyVolume.add(USDC, stake);
    if (entryFee > 0n) {
      dailyFees.add(USDC, entryFee, ENTRY_FEES);
      dailyRevenue.add(USDC, entryFee, ENTRY_FEES_TO_PROTOCOL);
      dailyProtocolRevenue.add(USDC, entryFee, ENTRY_FEES_TO_PROTOCOL);
    }
  }

  for (const log of claims) {
    const profitFee = word(log.data, 1);
    if (profitFee === 0n) continue;
    dailyFees.add(USDC, profitFee, PROFIT_FEES);
    dailyRevenue.add(USDC, profitFee, PROFIT_FEES_TO_PROTOCOL);
    dailyProtocolRevenue.add(USDC, profitFee, PROFIT_FEES_TO_PROTOCOL);
  }

  return {
    dailyVolume,
    dailyFees,
    dailyUserFees: dailyFees.clone(),
    dailyRevenue,
    dailyProtocolRevenue,
  };
};

const methodology = {
  Volume: "Gross USDC stake on Totalis RFQ accepts, including the entry fee. One-leg and multi-leg positions both count. A claim is settlement and is not volume. Outcome singles are a separate listing and use price times size, which excludes the builder fee.",
  Fees: "Entry fee taken when an RFQ opens, plus the profit fee taken when winnings are claimed. Both are paid by the position holder.",
  UserFees: "Entry fees and profit fees paid by the position holder.",
  Revenue: "Entry fees and profit fees retained by Totalis. The entry fee is taken from the taker's stake before the net joins the maker's vault_gross and stake_escrow. The profit fee is taken from the taker's winnings. Neither fee enters maker capital.",
  ProtocolRevenue: "Entry fees and profit fees retained by Totalis. withdrawMaker pays only free collateral from the maker lanes, so an outside maker cannot withdraw these fees.",
};

const breakdownMethodology = {
  Fees: {
    [ENTRY_FEES]: "Taker fee taken from the stake when an RFQ position opens.",
    [PROFIT_FEES]: "Fee taken from profit when a winning position is claimed.",
  },
  UserFees: {
    [ENTRY_FEES]: "Taker fee paid by the position holder when an RFQ opens.",
    [PROFIT_FEES]: "Profit fee paid by the position holder when winnings are claimed.",
  },
  Revenue: {
    [ENTRY_FEES_TO_PROTOCOL]: "Entry fee taken from the taker's stake before the net reaches maker capital, and retained by Totalis.",
    [PROFIT_FEES_TO_PROTOCOL]: "Profit fee taken from the taker's winnings, not from maker capital, and retained by Totalis.",
  },
  ProtocolRevenue: {
    [ENTRY_FEES_TO_PROTOCOL]: "Entry fee retained by Totalis. It never enters vault_gross, so withdrawMaker cannot take it.",
    [PROFIT_FEES_TO_PROTOCOL]: "Profit fee retained by Totalis. It never enters vault_gross, so withdrawMaker cannot take it.",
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
