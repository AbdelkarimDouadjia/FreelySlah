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
        toast.info("Removed from saved projects");
      } else {
        await newRequest.post(`/users/me/saved-projects/${projectId}`);
        toast.success("Project saved");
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
  const list = useList("projects", "/projects", {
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

  return (
    <ListingLayout
      title="Find work"
      subtitle="Browse open projects posted by clients and send your proposal."
      search={q.search}
      onSearch={(search) => setQ({ search })}
      searchPlaceholder="Search projects by keyword or skill"
      query={list}
      total={list.total}
      page={page}
      pages={list.pages}
      onPage={(p) => setQ({ page: String(p) }, { resetPage: false })}
      grid="grid-cols-1"
      filters={
        <>
          <FilterGroup label="Category">
            <SelectFilter value={q.category} onChange={(category) => setQ({ category })} options={Object.keys(CATEGORIES)} />
          </FilterGroup>
          <FilterGroup label="Budget type">
            <SelectFilter
              value={q.budgetType}
              onChange={(budgetType) => setQ({ budgetType })}
              options={[
                { value: "fixed", label: "Fixed price" },
                { value: "hourly", label: "Hourly" },
              ]}
            />
          </FilterGroup>
          <FilterGroup label="Budget">
            <RangeFilter key={`${q.min}-${q.max}`} min={q.min} max={q.max} onApply={(min, max) => setQ({ min, max })} />
          </FilterGroup>
          <FilterGroup label="Experience level">
            <SelectFilter
              value={q.scopeLevel}
              onChange={(scopeLevel) => setQ({ scopeLevel })}
              options={["Entry level", "Intermediate level", "Expert level"]}
            />
          </FilterGroup>
          <FilterGroup label="Duration">
            <SelectFilter
              value={q.scopeDuration}
              onChange={(scopeDuration) => setQ({ scopeDuration })}
              options={["1 to 3 months", "3 to 6 months", "More than 6 months"]}
            />
          </FilterGroup>
          <FilterGroup label="Location">
            <SelectFilter value={q.location} onChange={(location) => setQ({ location })} options={WILAYAS} />
          </FilterGroup>
        </>
      }
    >
      {list.items.map((p) => (
        <ProjectCard
          key={p._id}
          project={p}
          actions={
            saved.enabled && (
              <button
                type="button"
                onClick={() => saved.toggle(p._id)}
                className="text-xl text-[#5BBB7B] shrink-0"
                title={saved.isSaved(p._id) ? "Unsave" : "Save"}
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
