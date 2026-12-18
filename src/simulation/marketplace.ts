import type { MarketOffer, MarketBid, MarketTrade, MarketState, BuildingState, SimulationConfig } from '@/types';

/**
 * P2P Energy Marketplace simulator.
 * Creates an internal energy exchange where buildings with surplus
 * can offer energy and buildings with deficit can bid for it.
 * The marketplace settles trades at an internal price between grid buy and sell rates.
 */

export function buildMarketState(
  buildings: BuildingState[],
  config: SimulationConfig,
  gridPrice: number
): MarketState {
  const offers: MarketOffer[] = [];
  const bids: MarketBid[] = [];

  // Internal price: between grid buy price and a nominal sell rate (70% of buy)
  const internalPrice = gridPrice * 0.75;

  for (const b of buildings) {
    const surplus = b.solarOutput - b.demand;
    if (surplus > 0.5) {
      offers.push({
        buildingId: b.id,
        buildingName: b.name,
        amount: parseFloat(Math.min(surplus, config.energySharingLimit).toFixed(2)),
        price: parseFloat(internalPrice.toFixed(4)),
      });
    } else if (surplus < -0.5) {
      bids.push({
        buildingId: b.id,
        buildingName: b.name,
        amount: parseFloat(Math.min(Math.abs(surplus), config.energySharingLimit).toFixed(2)),
        maxPrice: parseFloat(gridPrice.toFixed(4)),
      });
    }
  }

  // Match offers to bids (greedy: largest offer to largest bid)
  const trades: MarketTrade[] = [];
  const sortedOffers = [...offers].sort((a, b) => b.amount - a.amount);
  const sortedBids = [...bids].sort((a, b) => b.amount - a.amount);

  const offerUsed = new Map<string, number>();
  const bidUsed = new Map<string, number>();

  for (const offer of sortedOffers) {
    for (const bid of sortedBids) {
      if (bid.buildingId === offer.buildingId) continue;
      const usedOffer = offerUsed.get(offer.buildingId) || 0;
      const usedBid = bidUsed.get(bid.buildingId) || 0;
      const availableOffer = offer.amount - usedOffer;
      const availableBid = bid.amount - usedBid;

      if (availableOffer <= 0.1 || availableBid <= 0.1) continue;

      const tradeAmount = Math.min(availableOffer, availableBid, config.energySharingLimit);
      if (tradeAmount > 0.1) {
        const tradePrice = parseFloat(internalPrice.toFixed(4));
        trades.push({
          sellerId: offer.buildingId,
          sellerName: offer.buildingName,
          buyerId: bid.buildingId,
          buyerName: bid.buildingName,
          amount: parseFloat(tradeAmount.toFixed(2)),
          price: tradePrice,
          totalValue: parseFloat((tradeAmount * tradePrice).toFixed(2)),
        });
        offerUsed.set(offer.buildingId, usedOffer + tradeAmount);
        bidUsed.set(bid.buildingId, usedBid + tradeAmount);
      }
    }
  }

  const totalTraded = trades.reduce((s, t) => s + t.amount, 0);
  const totalValue = trades.reduce((s, t) => s + t.totalValue, 0);

  return {
    offers,
    bids,
    trades,
    internalPrice: parseFloat(internalPrice.toFixed(4)),
    totalTraded: parseFloat(totalTraded.toFixed(2)),
    totalValue: parseFloat(totalValue.toFixed(2)),
  };
}
