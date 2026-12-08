import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BsBookmarkFill } from "react-icons/bs";
import ProjectCard from "../../components/cards/ProjectCard.jsx";
import { Container, EmptyState, PageHeader, Spinner } from "../../components/ui";
import { useSavedProjects } from "../FindJob/FindJob.jsx";
import newRequest from "../../utils/newRequest";

const SavedProjects = () => {
  const saved = useSavedProjects();
  const { data = [], isLoading } = useQuery({
    queryKey: ["saved-projects"],
    queryFn: async () => (await newRequest.get("/users/me/saved-projects")).data,
  });

  return (
    <Container className="py-10">
      <PageHeader title="Saved projects" subtitle="Projects you bookmarked to apply later." />
      {isLoading ? (
        <Spinner />
      ) : data.length === 0 ? (
        <EmptyState
          title="No saved projects"
          text="Use the bookmark icon on a project to keep it here."
          action={<Link to="/findjob" className="btn-primary">Browse projects</Link>}
        />
      ) : (
        <div className="space-y-4">
          {data.map((p) => (
            <ProjectCard
              key={p._id}
              project={p}
              actions={
                <button className="text-xl text-[#5BBB7B]" onClick={() => saved.toggle(p._id)} title="Remove">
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
