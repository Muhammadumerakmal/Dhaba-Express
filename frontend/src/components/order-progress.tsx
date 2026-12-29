const steps = ["Bag", "Checkout", "Order tracking"] as const;

export function OrderProgress({ current }: { current: "bag" | "checkout" }) {
  const currentIndex = current === "bag" ? 0 : 1;
  return <nav className="order-progress" aria-label="Order progress">
    <ol>
      {steps.map((step, index) => <li key={step} aria-current={index === currentIndex ? "step" : undefined} data-complete={index < currentIndex}>
        <span className="order-progress-number" aria-hidden="true">{index + 1}</span>
        <span>{step}</span>
      </li>)}
    </ol>
  </nav>;
}
