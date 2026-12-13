import { useContext } from "react";
import { BsBookmark, BsBookmarkFill } from "react-icons/bs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "react-toastify";
import ListingLayout, { FilterGroup, RangeFilter, SelectFilter } from "../../components/ListingLayout.jsx";
import ProjectCard from "../../components/cards/ProjectCard.jsx";
import useList from "../../hooks/useList";
import useQueryParams from "../../hooks/useQueryParams";
import { CATEGORIES, WILAYAS } from "../../constants/catalog";
import { AuthContext } from "../../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { EmptyState } from "../../components/ui";
import { t, N_ } from "../../i18n";

const LIMIT = 20;

export const useSavedProjects = () => {
  const { currentUser } = useContext(AuthContext);
  const qc = useQueryClient();
  const saved = useQuery({
    queryKey: ["saved-ids"],
    queryFn: async () => (await newRequest.get("/users/me")).data.savedProjects || [],
    enabled: !!currentUser?.isSeller,
  });
  const ids = new Set((saved.data || []).map(String));
  const toggle = async (projectId) => {
    try {
      if (ids.has(projectId)) {
        await newRequest.delete(`/users/me/saved-projects/${projectId}`);
        toast.info(t("Removed from saved projects"));
      } else {
        await newRequest.post(`/users/me/saved-projects/${projectId}`);
        toast.success(t("Project saved"));
      }
      qc.invalidateQueries({ queryKey: ["saved-ids"] });
      qc.invalidateQueries({ queryKey: ["saved-projects"] });
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };
  return { enabled: !!currentUser?.isSeller, isSaved: (id) => ids.has(id), toggle };
};

const FindJob = () => {
  const [q, setQ] = useQueryParams();
  const page = Number(q.page) || 1;
  const saved = useSavedProjects();
  // Freelancers can switch to the projects the platform matched with their skills
  const matchesView = saved.enabled && q.view === "matches";
  const matches = useQuery({
    queryKey: ["recommended-projects"],
    queryFn: async () => (await newRequest.get("/projects/recommended")).data,
    enabled: matchesView,
  });
  const list = useList("projects", "/projects", {
    team: q.type === "team" ? "true" : undefined,
    supervisor: q.type === "supervisor" ? "true" : undefined,
    search: q.search,
    category: q.category,
    budgetType: q.budgetType,
    scopeLevel: q.scopeLevel,
    scopeDuration: q.scopeDuration,
    location: q.location,
    min: q.min,
    max: q.max,
    page,
    limit: LIMIT,
  });

  const items = matchesView ? matches.data || [] : list.items;
  const viewToggle = saved.enabled && (
    <div className="flex rounded-full border overflow-hidden text-sm">
      {[
        ["", N_("All projects")],
        ["matches", N_("Best matches for you")],
      ].map(([v, label]) => (
        <button
          key={label}
          type="button"
          aria-pressed={(q.view || "") === v}
          onClick={() => setQ({ view: v || undefined })}
          className={`px-4 py-1.5 ${(q.view || "") === v ? "bg-[#1F4B3F] text-white" : "bg-white"}`}
        >
          {t(label)}
        </button>
      ))}
    </div>
  );

  return (
    <ListingLayout
      title={t("Find work")}
      subtitle={t("Browse open projects posted by clients and send your proposal.")}
      search={q.search}
      onSearch={(search) => setQ({ search, view: undefined })}
      searchPlaceholder={t("Search projects by keyword or skill")}
      query={matchesView ? matches : list}
      total={matchesView ? items.length : list.total}
      page={matchesView ? 1 : page}
      pages={matchesView ? 1 : list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      grid="grid-cols-1"
      sort={viewToggle}
      empty={
        matchesView ? (
          <EmptyState title={t("No matches yet")} text={t("Add skills to your profile and publish services: we match projects with what you do.")} />
        ) : undefined
      }
      filters={!matchesView && (
        <>
          <FilterGroup label={t("Project type")}>
            <SelectFilter
              value={q.type}
              onChange={(type) => setQ({ type })}
              options={[
                { value: "team", label: t("Team projects") },
                { value: "supervisor", label: t("Supervisor wanted") },
              ]}
            />
          </FilterGroup>
          <FilterGroup label={t("Category")}>
            <SelectFilter value={q.category} onChange={(category) => setQ({ category })} options={Object.keys(CATEGORIES)} />
          </FilterGroup>
          <FilterGroup label={t("Budget type")}>
            <SelectFilter
              value={q.budgetType}
              onChange={(budgetType) => setQ({ budgetType })}
              options={[
                { value: "fixed", label: t("Fixed price") },
                { value: "hourly", label: t("Hourly") },
              ]}
            />
          </FilterGroup>
          <FilterGroup label={t("Budget")}>
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
          <FilterGroup label={t("Experience level")}>
            <SelectFilter
              value={q.scopeLevel}
              onChange={(scopeLevel) => setQ({ scopeLevel })}
              options={[N_("Entry level"), N_("Intermediate level"), N_("Expert level")]}
            />
          </FilterGroup>
          <FilterGroup label={t("Duration")}>
            <SelectFilter
              value={q.scopeDuration}
              onChange={(scopeDuration) => setQ({ scopeDuration })}
              options={[N_("1 to 3 months"), N_("3 to 6 months"), N_("More than 6 months")]}
            />
          </FilterGroup>
          <FilterGroup label={t("Location")}>
            <SelectFilter value={q.location} onChange={(location) => setQ({ location })} options={WILAYAS} />
          </FilterGroup>
        </>
      )}
    >
      {items.map((p) => (
        <ProjectCard
          key={p._id}
          project={p}
          actions={
            saved.enabled && (
              <button
                type="button"
                onClick={() => saved.toggle(p._id)}
                className="text-xl text-[#5BBB7B] shrink-0"
                title={saved.isSaved(p._id) ? t("Unsave") : t("Save")}
              >
                {saved.isSaved(p._id) ? <BsBookmarkFill /> : <BsBookmark />}
              </button>
            )
          }
        />
      ))}
    </ListingLayout>
  );
};

export default FindJob;
