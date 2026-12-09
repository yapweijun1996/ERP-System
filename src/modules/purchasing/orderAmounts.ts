import Decimal from 'decimal.js';

export function purchaseLineAmounts(qty: Decimal.Value, unitCost: Decimal.Value, rate: Decimal.Value) {
  const net = new Decimal(qty).mul(unitCost).toDecimalPlaces(2);
  const tax = net.mul(rate).div(100).toDecimalPlaces(2);
  return { net, tax };
}

export function estimatePurchaseOrder(
  lines: { qty: Decimal.Value; price: Decimal.Value }[],
  rate: Decimal.Value | null,
) {
  let subtotal = new Decimal(0);
  let taxTotal = new Decimal(0);
  for (const line of lines) {
    const { net, tax } = purchaseLineAmounts(line.qty, line.price, rate ?? 0);
    subtotal = subtotal.plus(net);
    taxTotal = taxTotal.plus(tax);
  }
  return {
    sub: subtotal.toNumber(),
    tax: rate === null ? null : taxTotal.toNumber(),
    total: rate === null ? null : subtotal.plus(taxTotal).toNumber(),
  };
}
