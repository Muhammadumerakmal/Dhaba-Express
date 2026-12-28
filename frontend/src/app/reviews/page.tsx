"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, messageOf, type PublicReview } from "@/lib/api";
import { formatDate, formatDateTime, timeAgo } from "@/lib/format";
import { Alert, EmptyState, PageHeader, Skeleton, Stars } from "@/components/ui";

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<PublicReview[] | null>(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    let active = true;
    api.publicReviews().then((result) => {
      if (active) { setReviews(result); setError(""); setHasMore(result.length >= 25); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load reviews."));
    });
    return () => { active = false; };
  }, [reloadKey]);

  async function loadMore() {
    if (loadingMore || !reviews || reviews.length === 0) return;
    setLoadingMore(true);
    try {
      const next = await api.publicReviews(reviews.length);
      setReviews((previous) => (next.length ? [...(previous ?? []), ...next] : previous));
      setHasMore(next.length >= 25);
    } catch {
      setError("Could not load more reviews. Try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  const count = reviews?.length ?? 0;
  const average = count ? reviews!.reduce((sum, review) => sum + review.rating, 0) / count : 0;

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Straight from the table"
        title="Verified customer reviews"
        subtitle="Every review here comes from a completed Dhaba Express order — no anonymous ratings."
        back={{ href: "/", label: "Back to menu" }}
        actions={<Link className="btn btn-primary btn-sm" href="/">Order something tasty</Link>}
      />

      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(""); setReviews(null); setReloadKey((key) => key + 1); }}>Try again</button>
        </div>
      )}

      {!reviews && !error && (
        <>
          <p role="status" className="loading-row mb-4"><span className="spinner" aria-hidden="true" />Loading reviews…</p>
          <div className="grid gap-4 sm:grid-cols-2" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => (
              <div className="panel review-card" key={index}>
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            ))}
          </div>
        </>
      )}

      {reviews?.length === 0 && (
        <EmptyState icon="dish" title="No published reviews yet">
          <p>Reviews are written by customers after a completed order. Be the first to share how your meal was.</p>
          <Link className="btn btn-primary" href="/">Browse the menu</Link>
        </EmptyState>
      )}

      {!!count && (
        <>
          <section className="panel mb-5" aria-label="Rating summary">
            <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="text-center sm:text-left">
                <p className="m-0 text-5xl font-extrabold leading-none tracking-tight">{average.toFixed(1)}</p>
                <Stars rating={average} large />
                <p className="m-0 mt-1 text-sm text-muted">{count} verified {count === 1 ? "review" : "reviews"}</p>
              </div>
              <ul className="status-bars">
                {[5, 4, 3, 2, 1].map((star) => {
                  const starCount = reviews!.filter((review) => Math.round(review.rating) === star).length;
                  const percent = Math.round((starCount / count) * 100);
                  return (
                    <li className="status-bar-row" key={star}>
                      <span>{star} star{star === 1 ? "" : "s"}</span>
                      <span className="status-bar-track" aria-hidden="true">
                        <span className="status-bar-fill" style={{ width: `${percent}%` }} />
                      </span>
                      <span className="status-bar-count">{starCount}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>

          <div className="grid gap-4 sm:grid-cols-2">
            {reviews!.map((review, index) => (
              <article key={index} className="panel review-card">
                <div className="review-head">
                  <Stars rating={review.rating} />
                  <span className="text-xs text-muted" title={formatDateTime(review.created_at)}>
                    {formatDate(review.created_at)} · {timeAgo(review.created_at)}
                  </span>
                </div>
                <p className="review-comment">
                  {review.comment || <span className="italic text-muted">No written comment — just the stars.</span>}
                </p>
              </article>
            ))}
          </div>

          {count > 0 && hasMore && (
            <div className="mt-4 text-center">
              <button type="button" className="btn btn-secondary" disabled={loadingMore} onClick={() => void loadMore()}>
                {loadingMore ? <><span className="spinner" aria-hidden="true" /> Loading more…</> : "Load more"}
              </button>
            </div>
          )}

          <p className="muted-sm mt-5 text-center">
            Finished an order? Leave a review from <Link className="link" href="/orders">My orders</Link>.
          </p>
        </>
      )}
    </main>
  );
}
