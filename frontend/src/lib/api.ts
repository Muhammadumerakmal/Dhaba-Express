/** API client for connecting the frontend to the backend. */

const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.trim();
export const API_BASE_URL = (configuredApiUrl || (process.env.NODE_ENV === "development" ? "http://localhost:8000" : "")).replace(/\/$/, "");

export interface PublicFeatureConfiguration {
  delivery_enabled: boolean;
  weather_estimates_enabled: boolean;
  sandbox_payments_enabled?: boolean;
  image_uploads_enabled?: boolean;
}

export interface User {
  id: string;
  username: string;
  role: "customer" | "admin" | "kitchen_staff" | "staff";
  email: string;
  is_active: boolean;
  can_verify_cash: boolean;
  can_manage_menu?: boolean;
}

export interface Customization {
  id: string;
  name: string;
  price_delta: number;
  is_required: boolean;
  is_active: boolean;
}

export interface Food {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  image_url?: string | null;
  price: number;
  cook_seconds: number;
  is_available: boolean;
  is_soft_deleted: boolean;
  customizations: Customization[];
}

export type Category = { id: string; name: string; description: string | null; is_active: boolean };
export type Ingredient = { id: string; name: string; unit: string; current_stock: number; minimum_stock: number; is_active: boolean };
export type Recipe = { ingredient_id: string; base_quantity: number; adjust_per_portion: number; adjust_per_customization: number };
export type Zone = { id: string; name: string; max_distance_km: number; rate_per_km: number; min_fee_cents: number; is_active: boolean };
export type ReviewStatus = "visible" | "hidden" | "removed";
export type Review = { id: string; order_id: string; rating: number; comment: string; status: ReviewStatus };
export type PublicReview = { rating: number; comment: string; created_at: string };
export type Notification = { id: string; title: string; message: string; order_id: string | null; created_at: string; read_at: string | null };
export type Backup = { id: string; created_at: string; size_bytes: number };
export type AuditEntry = {
  id: string;
  user_id: string;
  actor_username?: string | null;
  action: string;
  target_table: string;
  target_id: string;
  created_at: string;
  details: Record<string, unknown> | null;
};
export type Payment = {
  id: string;
  order_id: string;
  amount_cents: number;
  method: string;
  status: string;
  received_at: string | null;
  receipt_status: "recorded" | "reconciled" | null;
  receipt_recorded_by: string | null;
};
export type CashReceiptDetails = Pick<Payment, "amount_cents" | "status" | "receipt_status"> & { order_total_cents: number };
export type SalesReport = {
  total_orders: number; total_revenue_cents: number;
  best_selling_items: Array<{ food_id: string; count: number }>;
  sales_trend: Array<{ date: string; orders: number; revenue_cents: number }>;
  weekly_sales?: SalesReport["sales_trend"];
  monthly_sales?: SalesReport["sales_trend"];
  orders_by_status?: Record<string, number>;
  staff_activity?: Array<{ username: string; action: string; count: number }>;
  inventory_status: Array<Ingredient & { is_low_stock: boolean }>;
  ingredient_consumption: Array<{ ingredient_id: string; quantity: number }>;
  payment_reports: Array<{ method: string; status: string; count: number; total_cents: number }>;
};

export type Portion = "regular" | "large" | "family";
export type Fulfillment = "pickup" | "delivery";
export type PaymentMethod = "advance_deposit" | "cod" | "pickup" | "sandbox";

export interface OrderInput {
  items: Array<{ food_id: string; quantity: number; portion_size: Portion; customization_ids: string[] }>;
  pickup_delivery: Fulfillment;
  delivery_address?: string;
  payment_method: PaymentMethod;
  special_instructions?: string;
  expected_total_cents?: number;
}

export interface OrderTotals {
  total_cents: number;
  subtotal_cents: number;
  tax_cents: number;
  delivery_fee_cents: number;
}

interface OrderItem {
  id: string;
  food_id: string;
  quantity: number;
  portion_size: Portion;
  customization_ids: string[];
  food_name: string;
  customization_names: string[] | null;
  subtotal_cents: number;
}

export interface Order extends OrderTotals {
  id: string;
  status: string;
  payment_status: string | null;
  payment_method?: PaymentMethod | null;
  special_instructions?: string | null;
  pickup_delivery: Fulfillment;
  delivery_address: string | null;
  created_at: string;
  items: OrderItem[];
}

export interface KitchenOrder {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
  preparation_block_reason: string | null;
  special_instructions?: string | null;
  estimated_preparation_seconds: number;
  estimated_ready_at: string | null;
  order_items: Array<OrderItem & { food_name: string }>;
}

export interface KitchenStatus {
  orders_preparing: number;
  orders_waiting: number;
  max_simultaneous_preparing: number;
  slots_available: number;
}

export type KitchenBoard = { waiting: KitchenOrder[]; active: KitchenOrder[]; ready: KitchenOrder[]; status: KitchenStatus; checked_at: string };

export type OperationalTask = {
  id: string;
  assignee_id: string;
  kind: "pickup_handoff" | "dispatch" | "delivery_confirmation";
  status: "assigned" | "in_progress" | "completed";
  actionable: boolean;
  created_at: string;
  updated_at: string;
  order: Order;
};

export interface DashboardStats {
  total_orders: number;
  orders_by_status: Record<string, number>;
  total_revenue_cents: number;
  average_order_value_cents: number;
  low_stock_ingredients: number;
}

export interface TrackingStatus {
  order_id: string;
  current_status: string;
  last_updated: string;
  preparation_block_reason: string | null;
  estimated_preparation_seconds: number;
  estimated_ready_at?: string | null;
  checked_at?: string;
  estimated_delivery_minutes: number | null;
}

export interface OrderEvent {
  status: string;
  updated_at: string;
  preparation_block_reason?: string | null;
  estimated_preparation_seconds?: number;
  estimated_ready_at?: string | null;
  payment_status?: string | null;
}

export interface Ticket {
  id: string;
  subject: string;
  message: string;
  status: string;
  admin_reply: string | null;
}

export function messageOf(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export interface ApiError {
  detail: string | Array<{ msg: string }>;
  error_code?: string;
}

export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function isTemporaryApiFailure(error: unknown) {
  return error instanceof TypeError || (error instanceof ApiRequestError && (error.status === 429 || error.status >= 500));
}

function sessionIdentity(credential: string | null) {
  if (!credential) return null;
  try {
    const body = credential.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return (JSON.parse(atob(body)) as { sid?: string }).sid ?? credential;
  } catch {
    return credential;
  }
}

class ApiClient {
  private refreshing: { refreshToken: string; pending: Promise<string | null> } | null = null;

  private async renewSession(tokenAtRequest: string, refreshToken: string) {
    const current = localStorage.getItem("access_token");
    if (!current || sessionIdentity(localStorage.getItem("refresh_token")) !== sessionIdentity(refreshToken)) return null;
    if (current !== tokenAtRequest) return current;
    if (this.refreshing?.refreshToken === refreshToken) return this.refreshing.pending;

    const rotate = async () => {
      const latest = localStorage.getItem("refresh_token");
      if (sessionIdentity(latest) !== sessionIdentity(refreshToken)) return null;
      const access = localStorage.getItem("access_token");
      if (access !== tokenAtRequest) return access;
      const { access_token, refresh_token } = await this.refreshToken(refreshToken);
      if (localStorage.getItem("refresh_token") !== refreshToken) return null;
      if (refresh_token) localStorage.setItem("refresh_token", refresh_token);
      localStorage.setItem("access_token", access_token);
      return access_token;
    };
    const rotation = async () => typeof navigator !== "undefined" && navigator.locks
      ? navigator.locks.request("dhaba-session-refresh", rotate)
      : rotate();
    const pending = rotation().catch(() => null).finally(() => {
      if (this.refreshing?.pending === pending) this.refreshing = null;
    });
    this.refreshing = { refreshToken, pending };
    return pending;
  }

  private async response(
    endpoint: string,
    options: RequestInit = {},
    config: { timeoutMs?: number | null } = {},
  ): Promise<Response> {
    if (!API_BASE_URL) throw new ApiRequestError("The backend API URL is not configured for this deployment.", 503);
    const url = `${API_BASE_URL}${endpoint}`;
    const headers = new Headers(options.headers);
    if (typeof options.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const token = typeof window === "undefined" ? null : localStorage.getItem("access_token");
    const refreshToken = token ? localStorage.getItem("refresh_token") : null;
    if (token) headers.set("Authorization", `Bearer ${token}`);

    const timeoutMs = config.timeoutMs === undefined ? 15000 : config.timeoutMs;
    const callerSignal = options.signal ?? undefined;
    const timed = typeof timeoutMs === "number" && timeoutMs > 0;
    const controller = timed ? new AbortController() : null;
    const timer = timed ? setTimeout(() => controller!.abort(new DOMException("The request took too long to complete.", "TimeoutError")), timeoutMs) : null;
    const onAbort = () => controller?.abort(callerSignal?.reason);
    if (callerSignal) {
      if (callerSignal.aborted) controller?.abort(callerSignal.reason);
      else controller?.signal.addEventListener("abort", () => undefined, { once: true });
    }
    // Combine caller signal + timeout signal.
    let signal: AbortSignal | undefined = callerSignal;
    if (controller) {
      if (callerSignal) {
        if (callerSignal.aborted) controller.abort(callerSignal.reason);
        else callerSignal.addEventListener("abort", onAbort, { once: true });
        signal = controller.signal;
      } else {
        signal = controller.signal;
      }
    }

    let response: Response;
    try {
      response = await fetch(url, { ...options, headers, signal });
    } catch (error) {
      if (timed && controller?.signal.aborted && !callerSignal?.aborted) {
        throw new ApiRequestError("The server is taking too long to respond. Please check your connection and try again.", 504);
      }
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
      if (callerSignal) callerSignal.removeEventListener("abort", onAbort);
    }

    const authAction = ["/auth/login", "/auth/register", "/auth/refresh-token", "/auth/logout"].includes(endpoint);
    if (response.status === 401 && token && refreshToken && !authAction) {
      const renewed = await this.renewSession(token, refreshToken);
      if (renewed && sessionIdentity(localStorage.getItem("refresh_token")) === sessionIdentity(refreshToken)) {
        headers.set("Authorization", `Bearer ${renewed}`);
        // Retry once; no timeout stacking beyond the remaining/normal request timeout is fine here.
        const retryController = timed ? new AbortController() : null;
        const retryTimer = timed ? setTimeout(() => retryController!.abort(new DOMException("The request took too long to complete.", "TimeoutError")), timeoutMs as number) : null;
        const onRetryAbort = () => retryController?.abort(callerSignal?.reason);
        if (callerSignal && retryController) {
          if (callerSignal.aborted) retryController.abort(callerSignal.reason);
          else callerSignal.addEventListener("abort", onRetryAbort, { once: true });
        }
        try {
          response = await fetch(url, { ...options, headers, signal: retryController?.signal ?? callerSignal });
        } catch (error) {
          if (timed && retryController?.signal.aborted && !callerSignal?.aborted) {
            throw new ApiRequestError("The server is taking too long to respond. Please check your connection and try again.", 504);
          }
          throw error;
        } finally {
          if (retryTimer) clearTimeout(retryTimer);
          if (callerSignal) callerSignal.removeEventListener("abort", onRetryAbort);
        }
      }
    }

    if (!response.ok) {
      const errorData: ApiError = await response.json().catch(() => ({ detail: "Unknown error" }));
      const detail = errorData.detail;
      const message = (Array.isArray(detail) ? detail.map(({ msg }) => msg).join(". ") : detail) || `API error: ${response.status}`;
      throw new ApiRequestError(message, response.status);
    }

    return response;
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const response = await this.response(endpoint, options);
    return response.status === 204 ? undefined as T : response.json();
  }

  // Auth
  async register(data: { username: string; email: string; password: string }) {
    return this.request("/auth/register", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async login(data: { username: string; password: string; role?: User["role"] }) {
    const cookie = process.env.NEXT_PUBLIC_REFRESH_COOKIE_ENABLED === "true";
    const session = await this.request<{
      access_token: string; refresh_token: string | null; session_id: string; user: User;
    }>("/auth/login", {
      method: "POST",
      body: JSON.stringify(data),
      ...(cookie ? { credentials: "include", headers: { "X-Dhaba-Refresh": "cookie" } } as const : {}),
    });
    return { ...session, refresh_token: session.refresh_token ?? `cookie:${session.session_id}` };
  }

  async refreshToken(refreshToken: string) {
    return this.sessionAction<{ access_token: string; refresh_token?: string }>("/auth/refresh-token", refreshToken);
  }

  async logout(credential: string) {
    return this.sessionAction<void>("/auth/logout", credential);
  }

  private async sessionAction<T>(endpoint: string, credential: string) {
    const cookie = credential.startsWith("cookie:");
    return this.request<T>(endpoint, {
      method: "POST",
      credentials: cookie ? "include" : "omit",
      body: JSON.stringify(cookie ? {} : { refresh_token: credential }),
    });
  }

  async profile() { return this.request<User>("/auth/me"); }

  // Menu
  async getCategories() {
    return this.request<Array<{ id: string; name: string }>>("/menu/categories");
  }

  async getFoods(params?: { category_id?: string; available_only?: boolean }) {
    const searchParams = new URLSearchParams();
    if (params?.category_id) searchParams.set("category_id", params.category_id);
    if (params?.available_only !== undefined) searchParams.set("available_only", String(params.available_only));
    return this.request<Food[]>(`/menu/foods?${searchParams.toString()}`);
  }

  async getFood(foodId: string) {
    return this.request<Food>(`/menu/foods/${foodId}`);
  }

  // Orders
  async quoteOrder(data: OrderInput) {
    return this.request<OrderTotals & { customization_cents: number }>("/orders/quote", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async createOrder(data: OrderInput, idempotencyKey: string) {
    return this.request<Order>("/orders", {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: JSON.stringify(data),
    });
  }

  async getOrders(params?: { status?: string; skip?: number; limit?: number }) {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set("status", params.status);
    if (params?.skip !== undefined) searchParams.set("skip", String(params.skip));
    if (params?.limit !== undefined) searchParams.set("limit", String(params.limit));
    return this.request<Order[]>(`/orders?${searchParams.toString()}`);
  }

  async getOrder(orderId: string) {
    return this.request<Order>(`/orders/${orderId}`);
  }

  async modifyOrder(orderId: string, data: { item_id: string; quantity?: number; customization_ids?: string[]; portion_size?: Portion }) {
    return this.request<Order>(`/orders/${orderId}/modify`, {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async myReviews() { return this.request<Review[]>("/reviews"); }
  async publicReviews(offset = 0) { return this.request<PublicReview[]>(`/menu/reviews?offset=${offset}`); }

  async reviewOrder(id: string, rating: number, comment: string) {
    return this.request<Review>(`/orders/${id}/review`, { method: "POST", body: JSON.stringify({ rating, comment }) });
  }

  async cancelOrder(orderId: string) {
    return this.request<Order>(`/orders/${orderId}/cancel`, {
      method: "POST",
    });
  }

  async trackOrder(orderId: string) {
    return this.request<TrackingStatus>(`/orders/${orderId}/track`);
  }

  async streamOrder(orderId: string, signal: AbortSignal, update: (event: OrderEvent) => void) {
    const response = await this.response(`/orders/${orderId}/events`, {
      signal, headers: { Accept: "text/event-stream" },
    }, { timeoutMs: null });
    if (!response.body || !response.headers.get("Content-Type")?.startsWith("text/event-stream")) {
      throw new Error("Live order stream is unavailable.");
    }
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (done) return;
        buffer += decoder.decode(value, { stream: true });
        const messages = buffer.split("\n\n");
        buffer = messages.pop() ?? "";
        if (buffer.length > 32768) throw new Error("Live order event was too large.");
        for (const message of messages) {
          const data = message.split("\n").find((line) => line.startsWith("data: "));
          if (data) update(JSON.parse(data.slice(6)) as OrderEvent);
        }
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
  }

  async publicFeatures() {
    return this.request<PublicFeatureConfiguration>("/config/features");
  }

  // Payments
  async createPayment(data: { order_id: string; method: string; amount_cents: number }) {
    return this.request("/payments", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async verifyPayment(paymentId: string, amountCents: number) {
    return this.request<Payment>(`/payments/verify/${paymentId}?expected_amount_cents=${amountCents}`, {
      method: "POST",
    });
  }

  async reconcileCash(data: { order_id: string; amount_cents: number; received_at: string }) {
    return this.request<Payment>("/payments/reconcile", { method: "POST", body: JSON.stringify(data) });
  }

  async cashReceiptDetails(orderId: string, signal?: AbortSignal) {
    return this.request<CashReceiptDetails>(`/payments/reconcile/${encodeURIComponent(orderId)}`, { signal });
  }

  async getPayment(orderId: string) {
    return this.request<{ id: string; status: string }>(`/payments/order/${orderId}`);
  }

  async sandboxPayment(orderId: string, outcome: "succeed" | "fail", requestKey: string) {
    return this.request<{ status: "paid" | "failed" }>(`/payments/sandbox/${orderId}`, {
      method: "POST", body: JSON.stringify({ outcome, request_key: requestKey }),
    });
  }

  async pendingCash(offset = 0, orderId = "", view: "open" | "receipts" = "open") {
    const params = new URLSearchParams({ offset: String(offset), view });
    if (orderId) params.set("order_id", orderId);
    return this.request<Payment[]>(`/payments/pending?${params}`);
  }

  async kitchenBoard(signal?: AbortSignal) { return this.request<KitchenBoard>("/kitchen/board", { signal }); }

  // Kitchen
  async getKitchenQueue() {
    return this.request<KitchenOrder[]>("/kitchen/queue");
  }

  async getActiveKitchenOrders() {
    return this.request<KitchenOrder[]>("/kitchen/active");
  }

  async getKitchenStatus() {
    return this.request<KitchenStatus>("/kitchen/status");
  }

  async startPreparing(orderId: string) {
    return this.request(`/kitchen/orders/${orderId}/start`, {
      method: "POST",
    });
  }

  async updateKitchenOrderStatus(orderId: string, status: string) {
    return this.request(`/kitchen/orders/${orderId}/update-status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });
  }

  // Inventory
  async getIngredients(params?: { low_stock_only?: boolean }) {
    const searchParams = new URLSearchParams();
    if (params?.low_stock_only) searchParams.set("low_stock_only", "true");
    return this.request<Ingredient[]>(`/inventory/ingredients?${searchParams.toString()}`);
  }

  async updateIngredient(ingredientId: string, data: Partial<Omit<Ingredient, "id">>) {
    return this.request<Ingredient>(`/inventory/ingredients/${ingredientId}`, {
      method: "PUT",
      body: JSON.stringify(data),
    });
  }

  async createIngredient(data: Omit<Ingredient, "id">) {
    return this.request<Ingredient>("/inventory/ingredients", { method: "POST", body: JSON.stringify(data) });
  }

  async getRecipe(foodId: string) { return this.request<Recipe[]>(`/inventory/recipes/${foodId}`); }

  async saveRecipe(foodId: string, recipes: Recipe[]) {
    return this.request<Recipe[]>(`/inventory/recipes/${foodId}`, { method: "PUT", body: JSON.stringify({ recipes }) });
  }

  // Delivery
  async getDeliveryZones() {
    return this.request<Zone[]>("/delivery/zones");
  }

  async saveZone(data: Omit<Zone, "id">, id?: string) {
    return this.request<Zone>(id ? `/delivery/zones/${id}` : "/delivery/zones", {
      method: id ? "PUT" : "POST", body: JSON.stringify(data),
    });
  }

  async calculateDeliveryFee(data: { distance_km: number; is_delivery?: boolean }) {
    return this.request("/delivery/fee", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  // Weather
  async getWeatherEstimate(lat?: number, lng?: number) {
    const params = new URLSearchParams();
    if (lat) params.set("lat", String(lat));
    if (lng) params.set("lng", String(lng));
    return this.request(`/weather/estimate?${params.toString()}`);
  }

  // Support
  async createSupportTicket(data: { subject: string; message: string }) {
    return this.request<Ticket>("/support/tickets", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getSupportTickets(params?: { status?: string; offset?: number }) {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set("status", params.status);
    if (params?.offset) searchParams.set("offset", String(params.offset));
    return this.request<Ticket[]>(`/support/tickets?${searchParams.toString()}`);
  }

  async replyToTicket(ticketId: string, reply: string, status: string) {
    return this.request<Ticket>(`/support/tickets/${ticketId}/reply`, {
      method: "PUT", body: JSON.stringify({ reply, status }),
    });
  }

  // Admin
  async getDashboardStats() {
    return this.request<DashboardStats>("/admin/dashboard/stats");
  }

  async getAdminOrders(params?: { status?: string; stage?: "active" | "completed" | "cancelled"; skip?: number; limit?: number }) {
    const searchParams = new URLSearchParams();
    if (params?.status) searchParams.set("status", params.status);
    if (params?.stage) searchParams.set("stage", params.stage);
    if (params?.skip !== undefined) searchParams.set("skip", String(params.skip));
    if (params?.limit !== undefined) searchParams.set("limit", String(params.limit));
    return this.request<Order[]>(`/admin/orders?${searchParams.toString()}`);
  }

  async updateOrderStatus(orderId: string, status: string) {
    return this.request<Order>(`/admin/orders/${orderId}/status`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    });
  }

  async getAdminIngredients() {
    return this.getIngredients();
  }

  async staff() { return this.request<User[]>("/admin/staff"); }
  async staffStatus(id: string, active: boolean) {
    return this.request<User>(`/admin/staff/${id}/status`, { method: "PUT", body: JSON.stringify({ is_active: active }) });
  }
  async customers(offset = 0) { return this.request<User[]>(`/admin/customers?offset=${offset}`); }
  async customerStatus(id: string, active: boolean) {
    return this.request<User>(`/admin/customers/${id}/status`, { method: "PUT", body: JSON.stringify({ is_active: active }) });
  }
  async deactivateStaff(id: string) { return this.request(`/admin/staff/${id}`, { method: "DELETE" }); }
  async cashPermission(id: string, allowed: boolean) {
    return this.request<User>(`/admin/staff/${id}/cash-permission`, { method: "PUT", body: JSON.stringify({ can_verify_cash: allowed }) });
  }

  async catalogPermission(id: string, allowed: boolean) {
    return this.request<User>(`/admin/staff/${id}/catalog-permission`, {
      method: "PUT", body: JSON.stringify({ can_manage_menu: allowed }),
    });
  }

  async adminTasks(offset = 0) { return this.request<OperationalTask[]>(`/admin/tasks?offset=${offset}`); }
  async assignTask(orderId: string, assigneeId: string) {
    return this.request<OperationalTask>("/admin/tasks", {
      method: "POST", body: JSON.stringify({ order_id: orderId, assignee_id: assigneeId }),
    });
  }
  async staffTasks(history: boolean, offset: number) {
    return this.request<OperationalTask[]>(`/staff/tasks?history=${history}&offset=${offset}`);
  }
  async staffTask(id: string) { return this.request<OperationalTask>(`/staff/tasks/${id}`); }
  async updateStaffTask(id: string, status: "in_progress" | "completed") {
    return this.request<OperationalTask>(`/staff/tasks/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) });
  }

  async adminCategories() { return this.request<Category[]>("/admin/menu/categories"); }
  async adminFoods() { return this.request<Food[]>("/admin/menu/foods"); }

  async saveCategory(data: Omit<Category, "id">, id?: string) {
    return this.request<Category>(id ? `/admin/menu/categories/${id}` : "/admin/menu/categories", {
      method: id ? "PUT" : "POST", body: JSON.stringify(data),
    });
  }

  async saveFood(data: Omit<Food, "id" | "customizations" | "is_soft_deleted">, id?: string) {
    return this.request<Food>(id ? `/admin/menu/foods/${id}` : "/admin/menu/foods", {
      method: id ? "PUT" : "POST", body: JSON.stringify(data),
    });
  }

  async deactivateFood(id: string) { return this.request<void>(`/admin/menu/foods/${id}`, { method: "DELETE" }); }

  async uploadFoodImage(id: string, file: File) {
    return this.request<Food>(`/admin/menu/foods/${id}/image`, {
      method: "PUT", headers: { "Content-Type": file.type }, body: file,
    });
  }

  async updateFoodAvailability(id: string, price: number, isAvailable: boolean) {
    return this.request<Food>(`/admin/menu/foods/${id}`, {
      method: "PUT", body: JSON.stringify({ price, is_available: isAvailable }),
    });
  }

  async saveOption(foodId: string, data: Omit<Customization, "id">, optionId?: string) {
    const root = `/admin/menu/foods/${foodId}/customizations`;
    return this.request<Customization>(optionId ? `${root}/${optionId}` : root, {
      method: optionId ? "PUT" : "POST", body: JSON.stringify(data),
    });
  }

  async moderation(offset = 0) { return this.request<Review[]>(`/admin/reviews?offset=${offset}`); }
  async moderateReview(id: string, status: ReviewStatus) {
    return this.request<Review>(`/admin/reviews/${id}`, { method: "PUT", body: JSON.stringify({ status }) });
  }

  async notifications(offset = 0, unreadOnly = false) {
    return this.request<Notification[]>(`/notifications?offset=${offset}&unread_only=${unreadOnly}`);
  }
  async readNotification(id: string) { return this.request<Notification>(`/notifications/${id}/read`, { method: "PUT" }); }
  async sendNotification(title: string, message: string, targetUsers?: string[]) {
    return this.request<{ recipient_count: number }>("/admin/notifications/send", {
      method: "POST", body: JSON.stringify({ title, message, target_users: targetUsers }),
    });
  }

  async auditEntries({ offset, limit, query, target }: { offset: number; limit: number; query: string; target: string }) {
    const params = new URLSearchParams({ offset: String(offset), limit: String(limit) });
    if (query) params.set("q", query);
    if (target) params.set("target", target);
    return this.request<AuditEntry[]>(`/admin/audit?${params}`);
  }
  async backups() { return this.request<Backup[]>("/admin/backups"); }
  async createBackup() { return this.request<Backup>("/admin/backups", { method: "POST" }); }
  async restoreBackup(id: string, name: string) {
    return this.request<{ database: string; record_counts: Record<string, number> }>(`/admin/backups/${id}/restore`, {
      method: "POST", body: JSON.stringify({ destination_database: name }),
    });
  }

  async createStaff(data: { username: string; email: string; role: string; password: string }) {
    return this.request("/admin/staff", {
      method: "POST",
      body: JSON.stringify(data),
    });
  }

  async getTaxConfig() {
    return this.request<{ tax_percentage: number }>("/admin/taxes");
  }

  async updateTaxConfig(taxPercentage: number) {
    return this.request<{ tax_percentage: number }>("/admin/taxes", {
      method: "PUT", body: JSON.stringify({ tax_percentage: taxPercentage }),
    });
  }

  private reportPath(format: string, dateFrom?: string, dateTo?: string) {
    const searchParams = new URLSearchParams({ format });
    if (dateFrom) searchParams.set("date_from", dateFrom);
    if (dateTo) searchParams.set("date_to", dateTo);
    return `/admin/reports?${searchParams.toString()}`;
  }

  async generateReport(dateFrom?: string, dateTo?: string) {
    return this.request<SalesReport>(this.reportPath("json", dateFrom, dateTo));
  }

  async downloadReport(format: "pdf" | "excel", dateFrom?: string, dateTo?: string) {
    const response = await this.response(this.reportPath(format, dateFrom, dateTo));
    return response.blob();
  }
}

export const api = new ApiClient();
