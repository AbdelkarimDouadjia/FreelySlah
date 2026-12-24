import Explore, { HomeSearch } from "./Explore";
import Home from "./Home";

const HomePage = () => <Home search={<HomeSearch />} explore={<Explore />} />;

export default HomePage;
