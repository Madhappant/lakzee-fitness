"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Loader2, Save, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createProduct,
  PRODUCT_CATEGORIES,
  updateProduct,
} from "@/lib/api/pos";
import { formatInrFromPaise } from "@/lib/api/trainers";
import type { ProductCategory, ProductRecord } from "@/lib/api/types";

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  product?: ProductRecord | null;
}

export function ProductFormModal({
  isOpen,
  onClose,
  product = null,
}: ProductFormModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <ProductFormModalContent
          key={product ? product.id : "new-product"}
          onClose={onClose}
          product={product}
        />
      )}
    </AnimatePresence>
  );
}

function ProductFormModalContent({
  onClose,
  product,
}: {
  onClose: () => void;
  product: ProductRecord | null;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(product?.name ?? "");
  const [sku, setSku] = useState(product?.sku ?? "");
  const [category, setCategory] = useState<ProductCategory>(
    product?.category ?? "Supplement"
  );
  const [costRupees, setCostRupees] = useState(
    product ? (product.costPriceInPaise / 100).toString() : ""
  );
  const [sellingRupees, setSellingRupees] = useState(
    product ? (product.sellingPriceInPaise / 100).toString() : ""
  );
  const [stockQty, setStockQty] = useState(
    product ? String(product.stockQty) : "10"
  );
  const [lowStockThreshold, setLowStockThreshold] = useState(
    product ? String(product.lowStockThreshold) : "5"
  );
  const [isActive, setIsActive] = useState(product?.isActive ?? true);
  const [error, setError] = useState("");

  const costInPaise = Math.max(0, Math.round(Number(costRupees || 0) * 100));
  const sellingInPaise = Math.max(0, Math.round(Number(sellingRupees || 0) * 100));
  const profitInPaise = sellingInPaise - costInPaise;
  const marginPercent =
    sellingInPaise > 0 ? Math.round((profitInPaise / sellingInPaise) * 1000) / 10 : 0;

  const mutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        sku: sku.trim().toUpperCase(),
        category,
        costPriceInPaise: costInPaise,
        sellingPriceInPaise: sellingInPaise,
        stockQty: Math.max(0, Math.trunc(Number(stockQty || 0))),
        lowStockThreshold: Math.max(0, Math.trunc(Number(lowStockThreshold || 5))),
        isActive,
      };
      return product ? updateProduct(product.id, payload) : createProduct(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      queryClient.invalidateQueries({ queryKey: ["reports-pnl"] });
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!name.trim() || !sku.trim()) {
      setError("Product name and SKU are required.");
      return;
    }
    mutation.mutate();
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.96, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.96, y: 16 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        className="fixed left-1/2 top-1/2 z-50 w-[calc(100%-1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-3xl apple-glass-elevated p-5 sm:p-6 shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain"
      >
        <div className="flex items-center justify-between gap-4 mb-5">
          <div>
            <h2 id="product-modal-title" className="text-xl font-bold font-display">
              {product ? "Edit Store Product" : "Add Store Product"}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Pricing stored in integer paise for exact POS and P&amp;L accounting.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product dialog"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full hover:bg-muted transition-colors focus-gold"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/[0.14] px-4 py-3 text-sm text-[#EF4444]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="product-name" className="block text-sm font-medium mb-1.5">
              Product Name
            </label>
            <input
              id="product-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Isolate Whey Protein 1kg"
              className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm outline-none focus-gold"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="product-sku" className="block text-sm font-medium mb-1.5">
                SKU Code
              </label>
              <input
                id="product-sku"
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value.toUpperCase())}
                placeholder="WHEY-ISO-1KG"
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-mono-metric uppercase outline-none focus-gold"
              />
            </div>

            <div>
              <label htmlFor="product-category" className="block text-sm font-medium mb-1.5">
                Category
              </label>
              <div className="relative">
                <select
                  id="product-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ProductCategory)}
                  className="w-full rounded-xl border border-border bg-background pl-4 pr-10 py-2.5 text-sm focus-gold appearance-none"
                >
                  {PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="product-cost" className="block text-sm font-medium mb-1.5">
                Cost Price (₹ COGS)
              </label>
              <input
                id="product-cost"
                type="number"
                required
                min="0"
                step="0.01"
                value={costRupees}
                onChange={(e) => setCostRupees(e.target.value)}
                placeholder="2200"
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-mono-metric outline-none focus-gold"
              />
            </div>

            <div>
              <label htmlFor="product-selling" className="block text-sm font-medium mb-1.5">
                Selling Price (₹)
              </label>
              <input
                id="product-selling"
                type="number"
                required
                min="0"
                step="0.01"
                value={sellingRupees}
                onChange={(e) => setSellingRupees(e.target.value)}
                placeholder="3200"
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-mono-metric outline-none focus-gold"
              />
            </div>
          </div>

          {(costRupees || sellingRupees) && (
            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-foreground/[0.03] px-4 py-2.5 text-xs">
              <span className="text-muted-foreground">Unit Gross Margin Preview</span>
              <span
                className={`font-mono-metric font-bold ${
                  profitInPaise >= 0 ? "text-[#22C55E]" : "text-[#EF4444]"
                }`}
              >
                {formatInrFromPaise(profitInPaise)} ({marginPercent}%)
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="product-stock" className="block text-sm font-medium mb-1.5">
                Stock Quantity
              </label>
              <input
                id="product-stock"
                type="number"
                required
                min="0"
                step="1"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-mono-metric outline-none focus-gold"
              />
            </div>

            <div>
              <label htmlFor="product-threshold" className="block text-sm font-medium mb-1.5">
                Low Stock Alert At
              </label>
              <input
                id="product-threshold"
                type="number"
                required
                min="0"
                step="1"
                value={lowStockThreshold}
                onChange={(e) => setLowStockThreshold(e.target.value)}
                className="w-full rounded-xl border border-border bg-background px-4 py-2.5 text-sm font-mono-metric outline-none focus-gold"
              />
            </div>
          </div>

          <label className="flex items-center gap-3 rounded-xl border border-border/70 bg-foreground/[0.03] px-4 py-3 cursor-pointer">
            <input
              id="product-active"
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 accent-[#DBA12C]"
            />
            <span className="text-sm font-medium">Available for POS Checkout</span>
          </label>

          <button
            type="submit"
            disabled={mutation.isPending}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold transition-surface active:scale-[0.98] disabled:opacity-50 focus-gold"
          >
            {mutation.isPending ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Save className="w-5 h-5" />
            )}
            {product ? "Update Product" : "Save Product"}
          </button>
        </form>
      </motion.div>
    </>
  );
}
