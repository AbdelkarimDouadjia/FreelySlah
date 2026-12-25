import { useMemo } from "react";
import ListingLayout, { FilterGroup, RangeFilter, SelectFilter, LocationFilter } from "../../components/ListingLayout.jsx";
import TalentCard from "../../components/cards/TalentCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { countryOptions } from "../../constants/countries";
import i18n, { t } from "../../i18n";

const LIMIT = 24;

const FindTalent = () => {
  const [q, setQ] = useQueryParams();
  const lang = i18n.language || "en";
  const countries = useMemo(() => countryOptions(lang), [lang]);
  const order = q.sort || (q.search ? "relevance" : "online");
  const page = Number(q.page) || 1;
  const list = useList("talent", "/users", {
    search: q.search,
    skill: q.skill,
    country: q.country,
    city: q.city,
    near: q.near,
    radius: q.radius,
    freelancerType: q.freelancerType,
    maxRate: q.maxRate,
    sort: order,
    page,
    limit: LIMIT,
  });

  return (
    <ListingLayout
      title={t("Find talent")}
      subtitle={t("Discover freelancers and sellers, check their reviews and contact them directly.")}
      search={q.search}
      onSearch={(search) => setQ({ search })}
      searchPlaceholder={t("Search by name, title or skill")}
      query={list}
      total={list.total}
      page={page}
      pages={list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      grid="grid-cols-1 md:grid-cols-2"
      sort={
        <select aria-label={t("Sort by")} className="form-input !w-auto" value={order} onChange={(e) => setQ({ sort: e.target.value })}>
          {q.search && <option value="relevance">{t("Best match")}</option>}
          <option value="online">{t("Online first")}</option>
          <option value="rating">{t("Top rated")}</option>
          {q.near && <option value="distance">{t("Nearest first")}</option>}
        </select>
      }
      filters={
        <>
          <FilterGroup label={t("Skill")}>
            <input
              className="form-input"
              key={q.skill} defaultValue={q.skill} aria-label={t("Skill")}
              placeholder={t("e.g. React")}
              onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), setQ({ skill: e.currentTarget.value.trim() }))}
              onBlur={(e) => e.target.value.trim() !== (q.skill || "") && setQ({ skill: e.target.value.trim() })}
            />
          </FilterGroup>
          <FilterGroup label={t("Type")}>
            <SelectFilter
              value={q.freelancerType}
              onChange={(freelancerType) => setQ({ freelancerType })}
              options={[
                { value: "service", label: t("Freelancer (services)") },
                { value: "product", label: t("Seller (products)") },
              ]}
            />
          </FilterGroup>
          <FilterGroup label={t("Country")}>
            <select
              className="form-input"
              aria-label={t("Country")}
              value={q.country || ""}
              onChange={(e) => setQ({ country: e.target.value })}
            >
              <option value="">{t("All countries")}</option>
              {countries.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </select>
          </FilterGroup>
          <FilterGroup label={t("Wilaya / city")}>
            <LocationFilter q={q} setQ={setQ} field="city" />
          </FilterGroup>
          <FilterGroup label={t("Max hourly rate")}>
            <RangeFilter maxOnly key={q.maxRate} max={q.maxRate} onApply={(_, maxRate) => setQ({ maxRate })} />
          </FilterGroup>
        </>
      }
    >
      {list.items.map((u) => (
        <TalentCard key={u._id} user={u} heading="h2" />
      ))}
    </ListingLayout>
  );
};

export default FindTalent;
