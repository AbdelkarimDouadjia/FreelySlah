import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import { BackLink, Card, Container, Field, Spinner } from "../../components/ui";
import PageError from "../../components/PageError.jsx";
import useDraft from "../../hooks/useDraft";
import DraftNotice from "../../components/DraftNotice.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { FORM_QUERY } from "../../utils/formQuery";
import { plainText } from "../../utils/plainText";
import { uploadMany } from "../../utils/upload";
import { PRODUCT_CATEGORIES, WILAYAS } from "../../constants/catalog";
import { useAuth } from "../../context/AuthContext.jsx";
import { t } from "../../i18n";

const EMPTY = {
  title: "",
  description: "",
  category: "",
  price: "",
  stock: 1,
  condition: "new",
  location: "",
  deliveryDays: 3,
  shippingFee: 0,
  images: [],
  variants: [],
};

const NEW_VARIANT = { label: "", sku: "", price: "", stock: 1 };

/** Create or edit a product (route /createproduct or /updateproduct/:id). */
const ProductForm = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { currentUser } = useAuth();
  const [form, setForm, unsent] = useDraft(`product:${id || "new"}`, () => ({
    ...EMPTY, // a new product starts from the shop's own category and wilaya
    category: PRODUCT_CATEGORIES.includes(currentUser?.userStore?.storeCat) ? currentUser.userStore.storeCat : "",
    location: WILAYAS.includes(currentUser?.state) ? currentUser.state : "",
  }), { loading: Boolean(id) });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const existing = useQuery({
    queryKey: ["product-edit", id],
    queryFn: async () => (await newRequest.get(`/products/single/${id}`)).data,
    enabled: !!id,
    ...FORM_QUERY,
  });

  useEffect(() => {
    if (!existing.data) return;
    const saved = Object.fromEntries(Object.keys(EMPTY).map((k) => [k, existing.data[k] ?? EMPTY[k]]));
    unsent.load({ ...saved, description: plainText(saved.description) });
  }, [existing.data]); // eslint-disable-line react-hooks/exhaustive-deps -- once per answer

  if (id && existing.isLoading) return <Spinner full />;
  if (existing.isLoadingError) return <PageError error={existing.error} onRetry={existing.refetch} />; // never an empty form over a real product

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const variants = form.variants || [];
  const setVariant = (n, k) => (e) => setForm({ ...form, variants: variants.map((v, i) => (i === n ? { ...v, [k]: e.target.value } : v)) });
  const hasVariants = variants.length > 0;

  const addImages = async (files) => {
    if (!files.length) return;
    if (form.images.length + files.length > 8) return toast.error(t("You can add up to 8 images."));
    setUploading(true);
    try {
      const up = await uploadMany(files, "products");
      setForm((f) => ({ ...f, images: [...f.images, ...up.map((x) => x.url)] }));
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setUploading(false);
    }
    return undefined;
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.images.length) return toast.error(t("Add at least one image."));
    setSaving(true);
    const body = {
      title: form.title,
      description: form.description,
      category: form.category,
      price: Number(form.price),
      stock: Number(form.stock),
      condition: form.condition,
      location: form.location,
      deliveryDays: Number(form.deliveryDays),
      shippingFee: Number(form.shippingFee),
      images: form.images,
      // existing variants keep their _id, so orders that point at them stay valid
      variants: variants.map((v) => ({
        ...(v._id && { _id: v._id }),
        label: v.label,
        sku: v.sku || "",
        price: v.price === "" || v.price === null || v.price === undefined ? null : Number(v.price),
        stock: Number(v.stock),
      })),
    };
    try {
      const res = id ? await newRequest.put(`/products/${id}`, body) : await newRequest.post("/products", body);
      unsent.sent();
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["product", id] });
      toast.success(id ? t("Product updated") : t("Product published"));
      navigate(`/product/${res.data._id}`);
    } catch (err) {
      toast.error(getErrorMessage(err));
      setSaving(false);
    }
    return undefined;
  };

  return (
    <Container className="py-10 max-w-3xl">
      <BackLink to="/manageproducts">{t("My products")}</BackLink>
      <h1 className="text-3xl font-semibold mb-6">{id ? t("Edit product") : t("Add a product")}</h1>
      <DraftNotice draft={unsent} />
      <form onSubmit={submit} className="space-y-6">
        <Card>
          <Field label={t("Title")}>
            <input className="form-input" required maxLength={200} value={form.title} onChange={set("title")} />
          </Field>
          <Field label={t("Description")}>
            <textarea className="form-input min-h-[160px]" required value={form.description} onChange={set("description")} />
          </Field>
          <div className="grid sm:grid-cols-2 gap-x-4">
            <Field label={t("Category")}>
              <select className="form-input" required value={form.category} onChange={set("category")}>
                <option value="">{t("Choose…")}</option>
                {PRODUCT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{t(c)}</option>
                ))}
              </select>
            </Field>
            <Field label={t("Condition")}>
              <select className="form-input" value={form.condition} onChange={set("condition")}>
                <option value="new">{t("New")}</option>
                <option value="used">{t("Used")}</option>
                <option value="handmade">{t("Handmade")}</option>
              </select>
            </Field>
          </div>
        </Card>
        <Card>
          <h2 className="font-semibold mb-4">{t("Photos")}</h2>
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
            {form.images.map((src, i) => (
              <div key={src} className="relative aspect-square rounded-lg overflow-hidden bg-gray-100">
                <img src={src} alt="" className="w-full h-full object-cover" />
                {i === 0 && <span className="absolute bottom-1 start-1 text-[10px] bg-black/60 text-white px-1.5 rounded">{t("Cover")}</span>}
                <button
                  type="button"
                  onClick={() => setForm({ ...form, images: form.images.filter((x) => x !== src) })}
                  className="absolute top-1 end-1 bg-white/90 rounded-full w-6 h-6 text-sm"
                  aria-label={t("Remove image")}
                >
                  ×
                </button>
              </div>
            ))}
            {form.images.length < 8 && (
              <label className="relative focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-fs-brand aspect-square rounded-lg border-2 border-dashed border-gray-300 flex items-center justify-center text-sm text-gray-500 cursor-pointer hover:border-fs-brand">
                {uploading ? t("Uploading…") : t("+ Add")}
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => addImages(Array.from(e.target.files))} />
              </label>
            )}
          </div>
        </Card>
        <Card>
          <h2 className="font-semibold mb-4">{t("Price & delivery")}</h2>
          <div className="grid sm:grid-cols-3 gap-x-4">
            <Field label={t("Price (DA)")}>
              <input className="form-input" type="number" min="1" required value={form.price} onChange={set("price")} />
            </Field>
            <Field label={t("Stock")} hint={hasVariants ? t("The sum of the variants' stock") : undefined}>
              <input
                className="form-input"
                type="number"
                min="0"
                required
                disabled={hasVariants}
                value={hasVariants ? variants.reduce((s, v) => s + (Number(v.stock) || 0), 0) : form.stock}
                onChange={set("stock")}
              />
            </Field>
            <Field label={t("Shipping fee (DA)")} hint={t("0 = free shipping")}>
              <input className="form-input" type="number" min="0" value={form.shippingFee} onChange={set("shippingFee")} />
            </Field>
            <Field label={t("Ships within (days)")}>
              <input className="form-input" type="number" min="1" value={form.deliveryDays} onChange={set("deliveryDays")} />
            </Field>
            <Field label={t("Ships from (wilaya)")}>
              <select className="form-input" value={form.location} onChange={set("location")}>
                <option value="">{t("Choose…")}</option>
                {WILAYAS.map((w) => (
                  <option key={w} value={w}>{t(w)}</option>
                ))}
              </select>
            </Field>
          </div>
        </Card>
        <Card>
          <h2 className="font-semibold mb-1">{t("Variants")}</h2>
          <p className="text-sm text-gray-500 mb-4">
            {t("Sizes, colours or models, each with its own stock. Leave the price empty to use the product's price.")}
          </p>
          {variants.map((v, n) => (
            <div key={v._id || n} className="grid grid-cols-12 gap-2 mb-2 items-end" data-testid="variant-row">
              <label className="col-span-4 text-xs">
                {t("Name")}
                <input className="form-input" required maxLength={80} placeholder={t("Red / M")} value={v.label} onChange={setVariant(n, "label")} />
              </label>
              <label className="col-span-3 text-xs">
                {t("Price (DA)")}
                <input className="form-input" type="number" min="0" value={v.price ?? ""} onChange={setVariant(n, "price")} />
              </label>
              <label className="col-span-2 text-xs">
                {t("Stock")}
                <input className="form-input" type="number" min="0" step="1" required value={v.stock} onChange={setVariant(n, "stock")} />
              </label>
              <label className="col-span-2 text-xs">
                {t("SKU")}
                <input className="form-input" maxLength={60} value={v.sku || ""} onChange={setVariant(n, "sku")} />
              </label>
              <button
                type="button"
                className="col-span-1 text-gray-400 hover:text-red-500 text-xl pb-2"
                aria-label={t("Remove variant")}
                onClick={() => setForm({ ...form, variants: variants.filter((_, i) => i !== n) })}
              >
                ×
              </button>
            </div>
          ))}
          {variants.length < 50 && (
            <button type="button" className="btn-outline text-sm" onClick={() => setForm({ ...form, variants: [...variants, { ...NEW_VARIANT }] })}>
              {t("+ Add a variant")}
            </button>
          )}
        </Card>
        <div className="flex justify-end gap-3">
          <button type="button" className="btn-outline" onClick={() => navigate(-1)}>{t("Cancel")}</button>
          <button className="btn-primary" disabled={saving || uploading}>
            {saving ? t("Saving…") : id ? t("Save changes") : t("Publish product")}
          </button>
        </div>
      </form>
    </Container>
  );
};

export default ProductForm;
