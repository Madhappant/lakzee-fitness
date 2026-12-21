"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ChevronDown,
  Edit2,
  History,
  Loader2,
  Minus,
  PackagePlus,
  Plus,
  ReceiptText,
  Search,
  ShoppingBag,
  ShoppingCart,
  Trash2,
  XCircle,
} from "lucide-react";
import { ProductFormModal } from "@/components/pos/ProductFormModal";
import { fetchMembers } from "@/lib/api/members";
import {
  createPosSale,
  fetchPosSales,
  fetchProducts,
  POS_PAYMENT_METHODS,
  PRODUCT_CATEGORIES,
  restockProduct,
} from "@/lib/api/pos";
import { formatInrFromPaise, getCurrentMonthKey } from "@/lib/api/trainers";
import type {
  MemberRecord,
  PosPaymentMethod,
  POSSaleRecord,
  ProductCategory,
  ProductRecord,
} from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";
import { SEMANTIC_STYLES } from "@/lib/semantic-colors";

type PosTab = "checkout" | "inventory" | "sales";

interface CartLine {
  productId: string;
  qty: number;
}

export default function StorePosPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();

  const [activeTab, setActiveTab] = useState<PosTab>("checkout");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<ProductCategory | "ALL">("ALL");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Cart state
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [discountRupees, setDiscountRupees] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PosPaymentMethod>("UPI");
  const [checkoutError, setCheckoutError] = useState("");
  const [lastReceipt, setLastReceipt] = useState<POSSaleRecord | null>(null);

  // Sales History filters
  const [salesMonth, setSalesMonth] = useState(() => getCurrentMonthKey());
  const [salesPaymentFilter, setSalesPaymentFilter] = useState<PosPaymentMethod | "ALL">("ALL");
  const [salesSearch, setSalesSearch] = useState("");

  // Modals & quick restock state
  const [isProductModalOpen, setIsProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRecord | null>(null);
  const [restockTargetId, setRestockTargetId] = useState<string | null>(null);
  const [customRestockQty, setCustomRestockQty] = useState("5");

  const productsQuery = useQuery({
    queryKey: ["products", activeBranchId],
    queryFn: () => fetchProducts(),
  });

  const membersQuery = useQuery({
    queryKey: ["members", activeBranchId],
    queryFn: () => fetchMembers({ sort: "asc" }),
  });

  const salesQuery = useQuery({
    queryKey: ["pos-sales", activeBranchId, salesMonth, salesPaymentFilter, salesSearch],
    queryFn: () =>
      fetchPosSales({
        month: salesMonth || undefined,
        paymentMethod: salesPaymentFilter,
        search: salesSearch.trim() || undefined,
      }),
    enabled: activeTab === "sales",
  });

  const allProducts = useMemo(
    () => productsQuery.data?.data?.products ?? [],
    [productsQuery.data]
  );
  const summary = productsQuery.data?.data?.summary ?? {
    totalProducts: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    inventoryValueInPaise: 0,
  };
  const membersList: MemberRecord[] = useMemo(
    () => membersQuery.data?.data ?? [],
    [membersQuery.data]
  );

  const productMap = useMemo(
    () => new Map(allProducts.map((p) => [p.id, p])),
    [allProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (activeTab === "checkout" && !p.isActive) return false;
      if (selectedCategory !== "ALL" && p.category !== selectedCategory) return false;
      if (activeTab === "inventory" && lowStockOnly && p.stockQty > p.lowStockThreshold) {
        return false;
      }
      if (q && !p.name.toLowerCase().includes(q) && !p.sku.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [allProducts, activeTab, selectedCategory, lowStockOnly, searchQuery]);

  const cartDetails = useMemo(() => {
    const items = cart
      .map((line) => {
        const product = productMap.get(line.productId);
        if (!product) return null;
        return {
          product,
          qty: line.qty,
          lineTotalInPaise: product.sellingPriceInPaise * line.qty,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const subtotalInPaise = items.reduce((s, row) => s + row.lineTotalInPaise, 0);
    const rawDiscountInPaise = Math.max(0, Math.round(Number(discountRupees || 0) * 100));
    const discountInPaise = Math.min(subtotalInPaise, rawDiscountInPaise);
    const totalInPaise = Math.max(0, subtotalInPaise - discountInPaise);

    return { items, subtotalInPaise, discountInPaise, totalInPaise };
  }, [cart, productMap, discountRupees]);

  const restockMutation = useMutation({
    mutationFn: ({ id, qty }: { id: string; qty: number }) => restockProduct(id, qty),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      setRestockTargetId(null);
      setCustomRestockQty("5");
    },
  });

  const checkoutMutation = useMutation({
    mutationFn: () =>
      createPosSale({
        memberId: selectedMemberId || undefined,
        customerName: customerName.trim() || undefined,
        items: cart,
        discountInPaise: cartDetails.discountInPaise,
        paymentMethod,
      }),
    onSuccess: (res) => {
      setCheckoutError("");
      setLastReceipt(res.data);
      setCart([]);
      setDiscountRupees("");
      setSelectedMemberId("");
      setCustomerName("");
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["pos-sales"] });
      queryClient.invalidateQueries({ queryKey: ["reports-pnl"] });
      queryClient.invalidateQueries({ queryKey: ["reports"] });
    },
    onError: (err: Error) => {
      setCheckoutError(err.message);
    },
  });

  const addToCart = (product: ProductRecord) => {
    setCheckoutError("");
    setLastReceipt(null);
    setCart((prev) => {
      const existing = prev.find((c) => c.productId === product.id);
      if (existing) {
        if (existing.qty >= product.stockQty) return prev;
        return prev.map((c) =>
          c.productId === product.id ? { ...c, qty: c.qty + 1 } : c
        );
      }
      if (product.stockQty <= 0) return prev;
      return [...prev, { productId: product.id, qty: 1 }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCheckoutError("");
    const product = productMap.get(productId);
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.productId !== productId) return line;
          const nextQty = line.qty + delta;
          if (nextQty <= 0) return null;
          if (product && nextQty > product.stockQty) return line;
          return { ...line, qty: nextQty };
        })
        .filter((x): x is CartLine => x !== null)
    );
  };

  const removeFromCart = (productId: string) => {
    setCheckoutError("");
    setCart((prev) => prev.filter((c) => c.productId !== productId));
  };

  const getStockBadge = (product: ProductRecord) => {
    if (product.stockQty <= 0) {
      return { label: "Out of Stock", className: SEMANTIC_STYLES.danger.badge };
    }
    if (product.stockQty <= product.lowStockThreshold) {
      return {
        label: `Low: ${product.stockQty} left`,
        className: SEMANTIC_STYLES.warning.badge,
      };
    }
    return {
      label: `${product.stockQty} in stock`,
      className: SEMANTIC_STYLES.success.badge,
    };
  };

  const openNewProductModal = () => {
    setEditingProduct(null);
    setIsProductModalOpen(true);
  };

  const openEditProductModal = (product: ProductRecord) => {
    setEditingProduct(product);
    setIsProductModalOpen(true);
  };

  const salesSummary = salesQuery.data?.data?.summary ?? {
    salesCount: 0,
    revenueInPaise: 0,
    cogsInPaise: 0,
    grossProfitInPaise: 0,
  };
  const salesList = salesQuery.data?.data?.sales ?? [];

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold font-display">Store &amp; POS</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Supplements, apparel, atomic stock checkout, and sales ledger.
          </p>
        </div>

        <button
          type="button"
          onClick={openNewProductModal}
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold transition-surface active:scale-[0.98] gold-glow-sm focus-gold"
        >
          <PackagePlus className="w-5 h-5" />
          Add Product
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="apple-glass rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Catalog SKUs
            </span>
            <ShoppingBag className="w-4 h-4 text-[#DBA12C]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-metric">{summary.totalProducts}</p>
        </div>

        <div className={`apple-glass rounded-2xl p-4 sm:p-5 ${SEMANTIC_STYLES.warning.cardBorder}`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Low Stock Alerts
            </span>
            <AlertTriangle className={`w-4 h-4 ${SEMANTIC_STYLES.warning.icon}`} aria-hidden="true" />
          </div>
          <p className={`text-2xl font-bold font-mono-metric ${SEMANTIC_STYLES.warning.text}`}>
            {summary.lowStockCount}
          </p>
        </div>

        <div className={`apple-glass rounded-2xl p-4 sm:p-5 ${SEMANTIC_STYLES.danger.cardBorder}`}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Out of Stock
            </span>
            <XCircle className={`w-4 h-4 ${SEMANTIC_STYLES.danger.icon}`} aria-hidden="true" />
          </div>
          <p className={`text-2xl font-bold font-mono-metric ${SEMANTIC_STYLES.danger.text}`}>
            {summary.outOfStockCount}
          </p>
        </div>

        <div className="apple-glass rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Stock Cost Value
            </span>
            <Boxes className="w-4 h-4 text-[#22C55E]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-metric text-[#22C55E]">
            {formatInrFromPaise(summary.inventoryValueInPaise)}
          </p>
        </div>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        <button
          type="button"
          onClick={() => setActiveTab("checkout")}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-surface focus-gold ${
            activeTab === "checkout"
              ? "bg-[#DBA12C] text-[#0A0A0C]"
              : "apple-glass text-muted-foreground hover:text-foreground"
          }`}
        >
          <ShoppingCart className="w-4 h-4" />
          Quick Checkout
          {cart.length > 0 && (
            <span className="ml-1 rounded-full bg-background/20 px-2 py-0.5 text-xs font-mono-metric">
              {cart.reduce((s, c) => s + c.qty, 0)}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("inventory")}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-surface focus-gold ${
            activeTab === "inventory"
              ? "bg-[#DBA12C] text-[#0A0A0C]"
              : "apple-glass text-muted-foreground hover:text-foreground"
          }`}
        >
          <Boxes className="w-4 h-4" />
          Inventory ({allProducts.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("sales")}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-surface focus-gold ${
            activeTab === "sales"
              ? "bg-[#DBA12C] text-[#0A0A0C]"
              : "apple-glass text-muted-foreground hover:text-foreground"
          }`}
        >
          <History className="w-4 h-4" />
          Sales History
        </button>
      </div>

      {/* QUICK CHECKOUT TAB */}
      {activeTab === "checkout" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Product Grid */}
          <div className="lg:col-span-8 space-y-4">
            <div className="flex flex-col gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  aria-label="Search store products"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search products or SKU..."
                  className="w-full rounded-xl border border-border bg-background pl-10 pr-4 py-2.5 text-sm outline-none focus-gold"
                />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(["ALL", ...PRODUCT_CATEGORIES] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-surface focus-gold ${
                      selectedCategory === cat
                        ? "bg-[#DBA12C]/20 border-[#DBA12C]/60 text-[color:var(--brand-accent-text)]"
                        : "border-border bg-foreground/[0.03] text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {cat === "ALL" ? "All Items" : cat}
                  </button>
                ))}
              </div>
            </div>

            {productsQuery.isLoading ? (
              <div className="apple-glass rounded-2xl p-12 flex items-center justify-center">
                <Loader2 className="w-7 h-7 animate-spin text-[#DBA12C]" />
              </div>
            ) : filteredProducts.length === 0 ? (
              <div className="apple-glass rounded-2xl p-10 text-center text-muted-foreground">
                <ShoppingBag className="w-10 h-10 mx-auto mb-3 opacity-30" />
                <p className="font-medium text-foreground">No matching store products</p>
                <p className="text-xs mt-1">
                  Add supplements, shakers, apparel, or drinks using &ldquo;Add Product&rdquo;.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {filteredProducts.map((product) => {
                  const badge = getStockBadge(product);
                  const inCart = cart.find((c) => c.productId === product.id)?.qty ?? 0;
                  const canAdd = product.stockQty > inCart;

                  return (
                    <div
                      key={product.id}
                      data-testid={`pos-product-${product.sku}`}
                      className="apple-glass rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-[#DBA12C]/45 transition-surface"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex px-2 py-0.5 rounded-lg text-[11px] font-medium bg-foreground/[0.06] border border-border text-muted-foreground">
                            {product.category}
                          </span>
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </div>
                        <h3 className="font-bold text-base leading-snug text-foreground">
                          {product.name}
                        </h3>
                        <p className="text-xs font-mono-metric text-muted-foreground">
                          SKU: {product.sku}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-3">
                        <span className="text-lg font-bold font-mono-metric text-foreground">
                          {formatInrFromPaise(product.sellingPriceInPaise)}
                        </span>
                        <button
                          type="button"
                          disabled={!canAdd}
                          onClick={() => addToCart(product)}
                          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 transition-surface disabled:opacity-40 disabled:cursor-not-allowed focus-gold"
                        >
                          <Plus className="w-4 h-4" />
                          {inCart > 0 ? `Add (${inCart})` : "Add to Cart"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Floating Apple Glass Cart Drawer */}
          <div className="lg:col-span-4 space-y-4">
            {lastReceipt && (
              <div
                data-testid="pos-receipt-banner"
                className="apple-glass-elevated rounded-2xl p-5 border border-[#22C55E]/40 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-[#22C55E]">
                    <CheckCircle2 className="w-5 h-5 shrink-0" />
                    <div>
                      <p className="text-sm font-bold">Sale Completed</p>
                      <p className="text-xs font-mono-metric text-foreground">
                        {lastReceipt.invoiceNumber}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastReceipt(null)}
                    className="touch-target text-xs text-muted-foreground hover:text-foreground px-2.5 rounded-lg focus-gold"
                  >
                    Dismiss
                  </button>
                </div>
                <div className="space-y-1 text-xs text-muted-foreground border-t border-border/60 pt-2">
                  <div className="flex justify-between">
                    <span>Customer</span>
                    <span className="text-foreground font-medium">
                      {lastReceipt.customerName || "Walk-in Customer"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Method</span>
                    <span className="text-foreground font-medium">{lastReceipt.paymentMethod}</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-[#22C55E] pt-1">
                    <span>Paid Total</span>
                    <span className="font-mono-metric">
                      {formatInrFromPaise(lastReceipt.totalInPaise)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="apple-glass-elevated rounded-2xl p-5 space-y-4 lg:sticky lg:top-6">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-bold font-display flex items-center gap-2">
                  <ReceiptText className="w-5 h-5 text-[#DBA12C]" />
                  Checkout Cart
                </h2>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="text-xs text-muted-foreground hover:text-[#EF4444] transition-colors"
                  >
                    Clear Cart
                  </button>
                )}
              </div>

              {checkoutError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/[0.14] px-3.5 py-2.5 text-xs text-[#EF4444]"
                >
                  {checkoutError}
                </div>
              )}

              {cartDetails.items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                  Tap any product card to add items to this POS bill.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
                  {cartDetails.items.map(({ product, qty, lineTotalInPaise }) => (
                    <div
                      key={product.id}
                      className="rounded-xl border border-border/70 bg-foreground/[0.03] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{product.name}</p>
                        <p className="text-xs font-mono-metric text-muted-foreground">
                          {formatInrFromPaise(product.sellingPriceInPaise)} × {qty} ={" "}
                          <span className="text-foreground font-semibold">
                            {formatInrFromPaise(lineTotalInPaise)}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Decrease quantity of ${product.name}`}
                          onClick={() => updateCartQty(product.id, -1)}
                          className="touch-target sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-lg border border-border hover:bg-muted focus-gold"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <span className="w-6 text-center text-xs font-mono-metric font-bold">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Increase quantity of ${product.name}`}
                          disabled={qty >= product.stockQty}
                          onClick={() => updateCartQty(product.id, 1)}
                          className="touch-target sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-lg border border-border hover:bg-muted disabled:opacity-40 focus-gold"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Remove ${product.name} from cart`}
                          onClick={() => removeFromCart(product.id)}
                          className="touch-target sm:min-h-[36px] sm:min-w-[36px] flex items-center justify-center rounded-lg text-muted-foreground hover:text-[#EF4444] focus-gold"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Member & Walk-in Selector */}
              <div className="space-y-3 pt-2 border-t border-border/60">
                <div>
                  <label htmlFor="pos-member-select" className="block text-xs font-medium text-muted-foreground mb-1">
                    Member (Optional)
                  </label>
                  <div className="relative">
                    <select
                      id="pos-member-select"
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="w-full rounded-xl border border-border bg-background pl-3 pr-9 py-2 text-sm focus-gold appearance-none"
                    >
                      <option value="">Walk-in Customer</option>
                      {membersList.map((m) => {
                        const profileId = m.memberProfile?.id;
                        if (!profileId) return null;
                        return (
                          <option key={profileId} value={profileId}>
                            {m.memberProfile?.memberId} — {m.firstName} {m.lastName}
                          </option>
                        );
                      })}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>

                {!selectedMemberId && (
                  <div>
                    <label htmlFor="pos-walkin-name" className="block text-xs font-medium text-muted-foreground mb-1">
                      Walk-in Name (Optional)
                    </label>
                    <input
                      id="pos-walkin-name"
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Walk-in Customer"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus-gold"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pos-discount" className="block text-xs font-medium text-muted-foreground mb-1">
                      Discount (₹)
                    </label>
                    <input
                      id="pos-discount"
                      type="number"
                      min="0"
                      step="1"
                      value={discountRupees}
                      onChange={(e) => setDiscountRupees(e.target.value)}
                      placeholder="0"
                      className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm font-mono-metric outline-none focus-gold"
                    />
                  </div>
                  <div>
                    <span className="block text-xs font-medium text-muted-foreground mb-1">
                      Payment Method
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {POS_PAYMENT_METHODS.map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setPaymentMethod(method)}
                          className={`min-h-[44px] rounded-xl text-[11px] font-bold border transition-surface focus-gold ${
                            paymentMethod === method
                              ? "bg-[#DBA12C]/20 border-[#DBA12C]/60 text-[color:var(--brand-accent-text)]"
                              : "border-border bg-foreground/[0.03] text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {method}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Totals Summary */}
              <div className="space-y-1.5 border-t border-border/60 pt-3 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span>
                  <span className="font-mono-metric">
                    {formatInrFromPaise(cartDetails.subtotalInPaise)}
                  </span>
                </div>
                {cartDetails.discountInPaise > 0 && (
                  <div className="flex justify-between text-[#FACC15]">
                    <span>Discount</span>
                    <span className="font-mono-metric">
                      -{formatInrFromPaise(cartDetails.discountInPaise)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between items-baseline pt-1 text-base font-bold">
                  <span>Total Payable</span>
                  <span className="text-xl font-mono-metric text-[#F2C14E]">
                    {formatInrFromPaise(cartDetails.totalInPaise)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={cartDetails.items.length === 0 || checkoutMutation.isPending}
                onClick={() => checkoutMutation.mutate()}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold transition-surface active:scale-[0.98] disabled:opacity-45 disabled:cursor-not-allowed gold-glow-sm focus-gold"
              >
                {checkoutMutation.isPending ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-5 h-5" />
                )}
                Complete Sale
              </button>
            </div>
          </div>
        </div>
      )}

      {/* INVENTORY MANAGEMENT TAB */}
      {activeTab === "inventory" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Filter inventory products"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search SKU or name..."
                className="w-full rounded-xl border border-border bg-background pl-10 pr-4 py-2.5 text-sm outline-none focus-gold"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl apple-glass text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={lowStockOnly}
                  onChange={(e) => setLowStockOnly(e.target.checked)}
                  className="accent-[#FACC15]"
                />
                Low / Out of Stock Only
              </label>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-lg">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 border-b border-border text-muted-foreground text-xs uppercase">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Product / SKU</th>
                    <th className="px-5 py-3.5 font-semibold">Category</th>
                    <th className="px-5 py-3.5 font-semibold">Cost Price</th>
                    <th className="px-5 py-3.5 font-semibold">Selling Price</th>
                    <th className="px-5 py-3.5 font-semibold">Stock Status</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Quick Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredProducts.map((product) => {
                    const badge = getStockBadge(product);
                    const isRestockingThis = restockTargetId === product.id;

                    return (
                      <tr key={product.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-5 py-4">
                          <div className="font-semibold text-foreground">{product.name}</div>
                          <div className="text-xs font-mono-metric text-muted-foreground">
                            {product.sku} {!product.isActive && "· Inactive"}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs border border-border bg-secondary text-secondary-foreground">
                            {product.category}
                          </span>
                        </td>
                        <td className="px-5 py-4 font-mono-metric text-muted-foreground">
                          {formatInrFromPaise(product.costPriceInPaise)}
                        </td>
                        <td className="px-5 py-4 font-mono-metric font-bold text-foreground">
                          {formatInrFromPaise(product.sellingPriceInPaise)}
                        </td>
                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex items-center justify-end gap-2">
                            {isRestockingThis ? (
                              <div className="inline-flex items-center gap-1.5">
                                <input
                                  type="number"
                                  min="1"
                                  aria-label={`Restock quantity for ${product.name}`}
                                  value={customRestockQty}
                                  onChange={(e) => setCustomRestockQty(e.target.value)}
                                  className="w-16 rounded-lg border border-border bg-background px-2 py-1 text-xs font-mono-metric outline-none focus-gold"
                                />
                                <button
                                  type="button"
                                  disabled={restockMutation.isPending}
                                  onClick={() =>
                                    restockMutation.mutate({
                                      id: product.id,
                                      qty: Math.max(1, Math.trunc(Number(customRestockQty || 1))),
                                    })
                                  }
                                  className="min-h-[34px] px-2.5 rounded-lg bg-[#22C55E] text-[#0A0A0C] text-xs font-bold"
                                >
                                  Add
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRestockTargetId(null)}
                                  className="min-h-[34px] px-2 rounded-lg text-xs text-muted-foreground hover:text-foreground"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setRestockTargetId(product.id);
                                  setCustomRestockQty("5");
                                }}
                                className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#22C55E]/35 bg-[#22C55E]/[0.12] text-[#22C55E] text-xs font-semibold hover:bg-[#22C55E]/20 transition-colors focus-gold"
                              >
                                + Restock
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => openEditProductModal(product)}
                              aria-label={`Edit ${product.name}`}
                              className="w-9 h-9 flex items-center justify-center rounded-xl text-muted-foreground hover:text-[#DBA12C] hover:bg-[#DBA12C]/10 transition-colors focus-gold"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SALES HISTORY TAB */}
      {activeTab === "sales" && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="month"
                aria-label="Filter POS sales month"
                value={salesMonth}
                onChange={(e) => setSalesMonth(e.target.value)}
                className="rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-mono-metric outline-none focus-gold"
              />
              <div className="relative">
                <select
                  aria-label="Filter POS sales payment method"
                  value={salesPaymentFilter}
                  onChange={(e) =>
                    setSalesPaymentFilter(e.target.value as PosPaymentMethod | "ALL")
                  }
                  className="w-full rounded-xl border border-border bg-background pl-3.5 pr-9 py-2.5 text-sm focus-gold appearance-none"
                >
                  <option value="ALL">All Payment Methods</option>
                  {POS_PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              </div>
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                aria-label="Search POS invoices"
                value={salesSearch}
                onChange={(e) => setSalesSearch(e.target.value)}
                placeholder="Invoice #, customer, or item..."
                className="w-full rounded-xl border border-border bg-background pl-10 pr-4 py-2.5 text-sm outline-none focus-gold"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="apple-glass rounded-2xl p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                Bills Issued
              </p>
              <p className="text-2xl font-bold font-mono-metric mt-1">{salesSummary.salesCount}</p>
            </div>
            <div className={`apple-glass rounded-2xl p-4 ${SEMANTIC_STYLES.success.cardBorder}`}>
              <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                POS Sales Revenue
              </p>
              <p className="text-2xl font-bold font-mono-metric text-[#22C55E] mt-1">
                {formatInrFromPaise(salesSummary.revenueInPaise)}
              </p>
            </div>
            <div className="apple-glass rounded-2xl p-4 border-[#DBA12C]/30">
              <p className="text-xs uppercase tracking-wider text-muted-foreground font-semibold">
                Product Gross Profit
              </p>
              <p className="text-2xl font-bold font-mono-metric text-[#F2C14E] mt-1">
                {formatInrFromPaise(salesSummary.grossProfitInPaise)}
              </p>
            </div>
          </div>

          <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-lg">
            <div className="overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 border-b border-border text-muted-foreground text-xs uppercase">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Invoice #</th>
                    <th className="px-5 py-3.5 font-semibold">Customer</th>
                    <th className="px-5 py-3.5 font-semibold">Items</th>
                    <th className="px-5 py-3.5 font-semibold">Method</th>
                    <th className="px-5 py-3.5 font-semibold text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {salesQuery.isLoading && (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-muted-foreground">
                        <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
                        Loading POS sales...
                      </td>
                    </tr>
                  )}
                  {!salesQuery.isLoading && salesList.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                        No POS bills recorded for this filter.
                      </td>
                    </tr>
                  )}
                  {!salesQuery.isLoading &&
                    salesList.map((sale) => (
                      <tr key={sale.id} className="hover:bg-muted/30 transition-colors">
                        <td className="px-5 py-4">
                          <div className="font-mono-metric font-bold text-[#F2C14E]">
                            {sale.invoiceNumber}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {new Date(sale.soldAt).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <div className="font-medium text-foreground">
                            {sale.customerName || "Walk-in Customer"}
                          </div>
                          {sale.soldBy && (
                            <div className="text-xs text-muted-foreground">Sold by {sale.soldBy}</div>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          <div className="flex flex-wrap gap-1">
                            {sale.items.map((item, idx) => (
                              <span
                                key={`${sale.id}-item-${idx}`}
                                className="inline-flex px-2 py-0.5 rounded-lg text-xs bg-foreground/[0.06] border border-border"
                              >
                                {item.qty}× {item.productName}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <span className="inline-flex px-2.5 py-0.5 rounded-full text-xs font-semibold border border-border bg-secondary text-secondary-foreground">
                            {sale.paymentMethod}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right">
                          <div className="font-mono-metric font-bold text-[#22C55E]">
                            {formatInrFromPaise(sale.totalInPaise)}
                          </div>
                          {sale.discountInPaise > 0 && (
                            <div className="text-xs font-mono-metric text-[#FACC15]">
                              Disc: -{formatInrFromPaise(sale.discountInPaise)}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <ProductFormModal
        isOpen={isProductModalOpen}
        onClose={() => setIsProductModalOpen(false)}
        product={editingProduct}
      />
    </div>
  );
}
