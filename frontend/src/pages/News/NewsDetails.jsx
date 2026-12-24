import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import RichText from "../../components/RichText.jsx";
import { BackLink, Container, Spinner } from "../../components/ui";
import newRequest from "../../utils/newRequest";
import { formatDate } from "../../utils/format";
import { t } from "../../i18n";
import PageError from "../../components/PageError.jsx";

const NewsDetails = () => {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["news", id],
    queryFn: async () => (await newRequest.get(`/news/${id}`)).data,
  });
  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} />;
  return (
    <Container className="py-10 max-w-3xl">
      <BackLink to="/news">{t("All news")}</BackLink>
      <p className="text-sm text-gray-500">{formatDate(data.createdAt)}</p>
      <h1 dir="auto" className="text-3xl md:text-4xl font-semibold mt-2 mb-6">{data.title}</h1>
      {data.image && <img src={data.image} alt="" className="w-full rounded-2xl mb-8" />}
      <RichText html={data.content} className="text-[#333] leading-relaxed" />
    </Container>
  );
};

export default NewsDetails;
