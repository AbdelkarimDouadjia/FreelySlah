import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BsBookmarkFill } from "react-icons/bs";
import ProjectCard from "../../components/cards/ProjectCard.jsx";
import { Container, EmptyState, ErrorState, PageHeader, Spinner } from "../../components/ui";
import { useSavedProjects } from "../FindJob/FindJob.jsx";
import newRequest from "../../utils/newRequest";
import { t } from "../../i18n";

const SavedProjects = () => {
  const saved = useSavedProjects();
  const { data = [], isLoading, isLoadingError, error, refetch } = useQuery({
    queryKey: ["saved-projects"],
    queryFn: async () => (await newRequest.get("/users/me/saved-projects")).data,
  });

  return (
    <Container className="py-10">
      <PageHeader title={t("Saved projects")} subtitle={t("Projects you bookmarked to apply later.")} />
      {isLoading ? (
        <Spinner />
      ) : isLoadingError ? (
        <ErrorState error={error} onRetry={refetch} />
      ) : data.length === 0 ? (
        <EmptyState
          title={t("No saved projects")}
          text={t("Use the bookmark icon on a project to keep it here.")}
          action={<Link to="/findjob" className="btn-primary">{t("Browse projects")}</Link>}
        />
      ) : (
        <div className="space-y-4">
          {data.map((p) => (
            <ProjectCard
              key={p._id}
              project={p}
              actions={
                <button className="text-xl text-fs-brand" onClick={() => saved.toggle(p._id)} title={t("Remove")}>
                  <BsBookmarkFill />
                </button>
              }
            />
          ))}
        </div>
      )}
    </Container>
  );
};

export default SavedProjects;
