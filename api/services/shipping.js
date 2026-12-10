// Where a product order's parcel is. The seller moves it forward; a parcel that comes back
// to the seller cancels a cash-on-delivery order (nothing was paid) or refunds a prepaid one,
// and puts the stock back in both cases.

export const SHIPMENT_STEPS = ["preparing", "shipped", "in_transit", "out_for_delivery", "delivered", "delivery_failed", "returned_to_sender"];

// from → allowed next states
export const SHIPMENT_NEXT = {
  "": ["preparing", "shipped"],
  preparing: ["shipped"],
  shipped: ["in_transit", "out_for_delivery", "delivered", "delivery_failed", "returned_to_sender"],
  in_transit: ["out_for_delivery", "delivered", "delivery_failed", "returned_to_sender"],
  out_for_delivery: ["delivered", "delivery_failed", "returned_to_sender"],
  delivery_failed: ["in_transit", "out_for_delivery", "delivered", "returned_to_sender"],
  delivered: [],
  returned_to_sender: [],
};

export const canMoveShipment = (from, to) => (SHIPMENT_NEXT[from || ""] || []).includes(to);

// Order states in which the seller still updates the parcel
export const SHIPPABLE_ORDER = ["active", "delivered"];

export const SHIPMENT_MESSAGE = {
  preparing: "Your order is being prepared",
  shipped: "Your order was shipped",
  in_transit: "Your parcel is on its way",
  out_for_delivery: "Your parcel is out for delivery",
  delivered: "Your parcel was delivered",
  delivery_failed: "The delivery attempt failed",
  returned_to_sender: "Your parcel went back to the seller",
};
