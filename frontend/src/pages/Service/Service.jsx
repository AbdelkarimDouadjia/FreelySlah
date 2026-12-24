import "../../components/cards/commerce.css";
import { serviceArt } from "../../components/cards/serviceArt";
import ReportButton from "../../components/ReportButton.jsx";
import ShareButton from "../../components/ShareButton.jsx";
import { useContext, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { FiClock, FiLock, FiRefreshCw } from "react-icons/fi";
import BuyBar from "../../components/BuyBar.jsx";
import SaveButton from "../../components/SaveButton.jsx";
import { useRemember } from "../../hooks/useRecent";
import { slugify } from "../../constants/catalog";
import Gallery from "../../components/Gallery.jsx";
import RichText from "../../components/RichText.jsx";
import SellerCard from "../../components/SellerCard.jsx";
import ReviewsList from "../../components/ReviewsList.jsx";
import GigCard from "../../components/cards/GigCard.jsx";
import { LocalServiceInfo } from "../../components/ServiceBadges.jsx";
import BookingPanel from "../../components/BookingPanel.jsx";
import BookingSettings from "../../components/BookingSettings.jsx";
import { Card, Container, Spinner, Stars } from "../../components/ui";
import { AuthContext } from "../../context/AuthContext.jsx";
import useList from "../../hooks/useList";
import newRequest from "../../utils/newRequest";
import { formatDZD, rating } from "../../utils/format";
import { t as tr } from "../../i18n";
import PageError from "../../components/PageError.jsx";

const Service = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useContext(AuthContext);
  const [tierIndex, setTierIndex] = useState(0);
  const { data: gig, isLoading, error, refetch } = useQuery({
    queryKey: ["gig", id],
    queryFn: async () => (await newRequest.get(`/gigs/single/${id}`)).data,
  });
  useRemember("gigs", gig?._id);
  const related = useList("gigs", "/gigs", { category: gig?.category, exclude: id, limit: 4 }, { enabled: !!gig });

  if (isLoading) return <Spinner full />;
  if (error) return <PageError error={error} onRetry={refetch} />;

  const seller = gig.seller || gig.user;
  const tiers = gig.pricingTiers || [];
  const tier = tiers[tierIndex] || tiers[0];
  const isOwner = currentUser?._id === gig.userId;

  const order = () => {
    if (!currentUser) return navigate(`/login?next=${encodeURIComponent(`/checkout/service/${id}?tier=${tierIndex}`)}`);
    return navigate(`/checkout/service/${id}?tier=${tierIndex}`);
  };

  return (
    <>
      <Container className="shop-detail py-8">
        <nav className="crumbs" aria-label={tr("You are here")}>
          <Link to="/services">{tr("Services")}</Link>
          <Link to={`/services/${slugify(gig.category)}`}>{tr(gig.category)}</Link>
          {gig.subCategory && <Link to={`/services/${slugify(gig.subCategory)}`}>{tr(gig.subCategory)}</Link>}
        </nav>
        <div className="detail-layout">
          <div className="detail-lead space-y-6">
            <div>
              <h1 dir="auto" className="text-2xl md:text-3xl font-semibold text-[#222]">{gig.title}</h1>
              <div className="flex flex-wrap items-center gap-4 mt-3 text-sm text-gray-500">
                {gig.starNumber > 0 ? <Stars value={rating(gig.totalStars, gig.starNumber)} count={gig.starNumber} /> : <span>{tr("New service")}</span>}
                {gig.sales > 0 && <span>{tr("{{count}} order", { count: gig.sales })}</span>}
                {!gig.isActive && <span className="text-red-600">{tr("Paused")}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-x-5 mt-2">
                <SaveButton kind="gigs" id={gig._id} name={gig.title} label />
                <ShareButton title={gig.title} />
                <ReportButton targetType="gig" targetId={id} ownerId={gig.userId} />
              </div>
            </div>
            <LocalServiceInfo gig={gig} seller={seller} />
            <Gallery key={id} images={gig.serviceImages?.map(src => serviceArt(gig, src))} alt={gig.title} />
          </div>
          <div className="detail-story space-y-8">
            <section>
              <h2 className="text-xl font-semibold mb-3">{tr("About this service")}</h2>
              <RichText html={gig.serviceDescription} className="text-[#444] leading-relaxed" />
              {gig.serviceSearchTags?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {gig.serviceSearchTags.map((t) => (
                    <Link key={t} to={`/findservice?search=${encodeURIComponent(t)}`} className="text-xs bg-[#F1F2F4] px-3 py-1 rounded-full">
                      {t}
                    </Link>
                  ))}
                </div>
              )}
            </section>
            {tiers.length > 1 && (
              <section>
                <h2 className="text-xl font-semibold mb-3">{tr("Compare packages")}</h2>
                <div className="overflow-x-auto" role="region" aria-label={tr("Compare packages")} tabIndex={0}>
                  <table className="w-full text-sm bg-white border border-[#E9E9E9] rounded-xl">
                    <thead>
                      <tr className="border-b">
                        <td className="p-3" />
                        {tiers.map((t, i) => (
                          <th key={i} scope="col" className="text-start p-3">
                            {t.title || tr("Package {{number}}", { number: i + 1 })}
                            <div className="font-semibold text-fs-brand">{formatDZD(t.price)}</div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="border-b">
                        <th scope="row" className="p-3 text-start font-normal text-gray-500">{tr("Description")}</th>
                        {tiers.map((t, i) => (
                          <td dir="auto" key={i} className="p-3">{t.description}</td>
                        ))}
                      </tr>
                      <tr className="border-b">
                        <th scope="row" className="p-3 text-start font-normal text-gray-500">{tr("Delivery")}</th>
                        {tiers.map((t, i) => (
                          <td key={i} className="p-3">{tr("{{count}} day", { count: t.deliveryDays })}</td>
                        ))}
                      </tr>
                      <tr>
                        <th scope="row" className="p-3 text-start font-normal text-gray-500">{tr("Revisions")}</th>
                        {tiers.map((t, i) => (
                          <td key={i} className="p-3">{t.revisions ?? "—"}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </section>
            )}
            <ReviewsList itemId={gig._id} />
          </div>

          <aside className="detail-order space-y-6">
            {tier && (
              <Card>
                {tiers.length > 1 && (
                  <div className="package-picker">
                    {tiers.map((t, i) => (
                      <button
                        key={i}
                        aria-pressed={i === tierIndex}
                        onClick={() => setTierIndex(i)}
                        className={`flex-1 py-3 text-sm font-medium border-b-2 ${
                          i === tierIndex ? "border-fs-brand text-[#222]" : "border-transparent text-gray-500"
                        }`}
                      >
                        {t.title || tr("Package {{number}}", { number: i + 1 })}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2 items-baseline justify-between">
                  <p dir="auto" className="font-semibold">{tier.title}</p>
                  <p className="text-2xl font-semibold">{formatDZD(tier.price)}</p>
                </div>
                {tier.description && <p dir="auto" className="text-sm text-gray-600 mt-2">{tier.description}</p>}
                <div className="flex flex-wrap gap-5 text-sm text-gray-600 mt-4">
                  <span className="flex items-center gap-1.5"><FiClock aria-hidden="true" /> {tr("Delivered in {{count}} day", { count: tier.deliveryDays })}</span>
                  {tier.revisions !== undefined && <span className="flex items-center gap-1.5"><FiRefreshCw aria-hidden="true" /> {tr("{{count}} revision", { count: tier.revisions })}</span>}
                </div>
                {isOwner ? (
                  <Link to={`/updateservice/${gig._id}`} className="btn-outline w-full mt-5">
                    {tr("Edit my service")}
                  </Link>
                ) : (
                  <button onClick={order} disabled={!gig.isActive} className="btn-primary w-full mt-5">
                    {tr("Continue (")}{formatDZD(tier.price)})
                  </button>
                )}
                <p className="text-xs text-gray-500 mt-3 text-center">
                  <FiLock aria-hidden="true" className="inline me-1" />{tr("Your payment is held safely until you approve the delivery.")}
                </p>
              </Card>
            )}
            {isOwner ? (
              <BookingSettings gig={gig} onSaved={refetch} />
            ) : (
              gig.booking?.enabled && gig.isActive && <BookingPanel gig={gig} />
            )}
            <SellerCard seller={seller} />
          </aside>
        </div>

        {related.items.length > 0 && (
          <section className="mt-14">
            <h2 className="text-2xl font-semibold mb-5">{tr("Related services")}</h2>
            <div className="grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
              {related.items.map((g) => (
                <GigCard key={g._id} gig={g} />
              ))}
            </div>
          </section>
        )}
        {!isOwner && tier && gig.isActive && (
          <BuyBar price={formatDZD(tier.price)} note={tiers.length > 1 ? tier.title : gig.priceOnQuote ? tr("Visit from") : tr("Price")}>
            <button type="button" className="btn-primary" onClick={order}>{tr("Order now")}</button>
          </BuyBar>
        )}
      </Container>
    </>
  );
};

export default Service;
