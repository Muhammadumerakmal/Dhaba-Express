"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, messageOf, type OperationalTask } from "@/lib/api";
import { formatDateTime, orderStatusTone, paymentLabel, paymentTone, portionLabel, statusLabel, titleCase } from "@/lib/format";
import { money } from "@/lib/shop";
import { canUseCashDesk, TASK_LABELS } from "@/lib/workspaces";
import { useOperator } from "./operations-shell";
import { ElapsedTime, ReminderTimer } from "./operational-timer";
import { Alert, EmptyState, LoadingBlock, Notice, PageHeader, StatusBadge } from "./ui";

const PAGE_SIZE = 50;

function taskStatus(task: OperationalTask) {
  if (!task.actionable && task.status !== "completed") return "Order moved on";
  return titleCase(task.status);
}

export function StaffTasks({ history = false }: { history?: boolean }) {
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [tasks, setTasks] = useState<OperationalTask[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api.staffTasks(history, offset).then((result) => {
      if (active) { setTasks(result); setError(""); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load your tasks."));
    });
    return () => { active = false; };
  }, [history, offset, reload]);

  function changePage(next: number) {
    setError("");
    setTasks(null);
    setOffset(next);
  }

  function refresh() {
    setError("");
    setTasks(null);
    setReload((value) => value + 1);
  }

  return <main className="page-shell page-shell-wide">
    <PageHeader title={history ? "Task and order history" : "Assigned tasks"}
      subtitle={history ? "Completed assignments and orders that have moved to their next stage." : "Review ready orders, prepare handoffs, and track dispatch work assigned to you."}
      actions={<button className="btn btn-secondary btn-sm" type="button" onClick={refresh}>Refresh</button>} />
    {error && <div className="mb-4"><Alert>{error}</Alert></div>}
    {!tasks && !error && <LoadingBlock label="Loading tasks…" />}
    {tasks?.length === 0 && <EmptyState title={offset ? "No tasks on this page" : history ? "No assignments in history" : "No tasks assigned"} />}
    {!!tasks?.length && <ul className="staff-task-list">
      {tasks.map((task) => <li className="panel staff-task" key={task.id}>
        <div>
          <h2 className="panel-title">{TASK_LABELS[task.kind]}</h2>
          <p className="row-meta">Order #{task.order.id.slice(0, 8)} · {titleCase(task.order.pickup_delivery)} · {formatDateTime(task.updated_at)}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <StatusBadge tone={task.status === "completed" ? "green" : task.actionable ? "blue" : "neutral"}>{taskStatus(task)}</StatusBadge>
            <StatusBadge tone={orderStatusTone(task.order.status)}>{statusLabel(task.order.status)}</StatusBadge>
          </div>
        </div>
        <Link className="btn btn-secondary btn-sm" href={`/staff/tasks/${task.id}`}>View order and task</Link>
      </li>)}
    </ul>}
    {(offset > 0 || tasks?.length === PAGE_SIZE) && <div className="operations-pagination">
      <button className="btn btn-secondary btn-sm" type="button" disabled={offset === 0} onClick={() => changePage(offset - PAGE_SIZE)}>Previous</button>
      <button className="btn btn-secondary btn-sm" type="button" disabled={tasks?.length !== PAGE_SIZE} onClick={() => changePage(offset + PAGE_SIZE)}>Next</button>
    </div>}
  </main>;
}

export function StaffTaskDetail({ id }: { id: string }) {
  const user = useOperator();
  const [task, setTask] = useState<OperationalTask | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api.staffTask(id).then((result) => {
      if (active) { setTask(result); setError(""); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load this task."));
    });
    return () => { active = false; };
  }, [id, reload]);

  async function update(next: "in_progress" | "completed") {
    setBusy(true);
    setError("");
    try {
      setTask(await api.updateStaffTask(id, next));
    } catch (err: unknown) {
      setError(messageOf(err, "Could not update this task."));
    } finally {
      setBusy(false);
    }
  }

  const order = task?.order;
  return <main className="page-shell">
    <PageHeader title={task ? TASK_LABELS[task.kind] : "Task details"}
      back={task && !task.actionable ? { href: "/staff/history", label: "Task history" } : { href: "/staff", label: "Assigned tasks" }}
      actions={<button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={() => {
        setTask(null); setError(""); setReload((value) => value + 1);
      }}>Refresh</button>} />
    {error && <div className="mb-4"><Alert>{error}</Alert></div>}
    {!task && !error && <LoadingBlock label="Loading task…" />}
    {task && order && <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section className="panel">
        <h2 className="panel-title">Order #{order.id.slice(0, 8)}</h2>
        <p className="row-meta wrap-anywhere">{order.id}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <StatusBadge tone={orderStatusTone(order.status)}>{statusLabel(order.status)}</StatusBadge>
          <StatusBadge tone={paymentTone(order.payment_status)}>{paymentLabel(order.payment_status)}</StatusBadge>
        </div>
        <p className="mt-3 text-sm">{titleCase(order.pickup_delivery)} · {formatDateTime(order.created_at)}</p>
        {order.delivery_address && <p className="wrap-anywhere text-sm">{order.delivery_address}</p>}
        <ul className="kitchen-items my-4">
          {order.items.map((item) => <li key={item.id}>
            <span className="kitchen-qty">{item.quantity}×</span>
            <span><strong>{item.food_name}</strong> <span className="mini-tag">{portionLabel(item.portion_size)}</span>
              {!!item.customization_names?.length && <span className="block text-sm">{item.customization_names.join(" · ")}</span>}
              {!item.customization_names?.length && !!item.customization_ids.length && <span className="block text-sm">{item.customization_ids.length} extras</span>}
            </span>
          </li>)}
        </ul>
        {!order.items.length && <p className="field-hint">No items were recorded on this order.</p>}
        <p className="font-semibold">Order total {money(order.total_cents)}</p>
        {canUseCashDesk(user) && <Link className="btn btn-secondary btn-sm" href={`/staff/cash?order=${order.id}`}>Open cash desk for this order</Link>}
      </section>
      <section className="panel grid gap-3">
        <h2 className="panel-title">Task status</h2>
        <div><StatusBadge tone={task.status === "completed" ? "green" : task.actionable ? "blue" : "neutral"}>{taskStatus(task)}</StatusBadge></div>
        <p className="row-meta">Last updated {formatDateTime(task.updated_at)}</p>
        {task.actionable && <button className="btn btn-primary" type="button" disabled={busy}
          onClick={() => void update(task.status === "assigned" ? "in_progress" : "completed")}>
          {busy ? "Saving…" : task.status === "assigned" ? "Start task" : "Complete task"}
        </button>}
        {task.status === "completed" && <Notice>Task completed. The assignment is in your history.</Notice>}
        {task.actionable && task.status === "in_progress" && <p className="row-meta">
          Task elapsed <ElapsedTime since={task.updated_at} />
        </p>}
        {task.actionable && <ReminderTimer taskKey={`${user.id}:${task.id}`} />}
        <p className="field-hint">Administrators record the final pickup, dispatch, or delivery status.</p>
      </section>
    </div>}
  </main>;
}
