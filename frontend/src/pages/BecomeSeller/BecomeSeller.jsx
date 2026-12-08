import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import { FaArrowRightLong } from "react-icons/fa6";
import AboutArea from "./components/AboutArea.jsx";
import { Modal } from "../../components/ui";
import { useAuth } from "../../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest";

const BecomeSeller = () => {
  const navigate = useNavigate();
  const { currentUser, updateUser } = useAuth();
  const [choosing, setChoosing] = useState(false);

  const become = async (freelancerType) => {
    try {
      const res = await newRequest.put("/users/me/mode", { isSeller: true, freelancerType });
      updateUser(res.data);
      toast.success("You are now a seller! Let's create your first listing.");
      navigate(freelancerType === "product" ? "/createproduct" : "/createservice");
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  const start = () => {
    if (!currentUser) return navigate("/signup");
    if (currentUser.isSeller) return navigate("/homefreelancer");
    if (currentUser.freelancerType) return become(currentUser.freelancerType);
    return setChoosing(true);
  };

  return (
    <>
      <section className="my-11 py-20 bg-[#1F4B3F] bg-[url('/static/images/background/cta-service-v1-bg.jpg')] bg-blend-multiply bg-no-repeat bg-cover bg-center relative">
        <div className="w-full px-3 mx-auto min-[576px]:max-w-[540px] min-[768px]:max-w-[720px] min-[992px]:max-w-[960px] min-[1200px]:max-w-[1140px] min-[1400px]:max-w-[1320px] !py-18">
          <div className="row">
            <div className="col-lg-12">
              <div className="main-title relative lg-b:mb-[60px] mb-[30px]">
                <h2 className="title font-bold text-white leading-[1.3125] mt-0 mb-5 !text-5xl xs-b:text-[32px] text-[20px]">
                  Start Your Freelancing Journey
                </h2>
                <p className="font-normal my-0 mx-0 text-white leading-[1.85] bg-[#ffffff24] px-4 py-1 rounded-lg w-fit">
                  Turn your skills into a profitable business with our platform.
                </p>
              </div>
              <a
                className="ud-btn btn-thm bg-[#5bbb7b] border-2 border-[#5bbb7b] text-white cursor-pointer font-medium flex justify-center items-center text-lg w-fit"
                onClick={start}
              >
                Become Seller
                <FaArrowRightLong className="ml-[10px] -rotate-45 text-white" />
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="my-11 py-20 bg-gray-100">
        <div className="w-full px-3 mx-auto min-[576px]:max-w-[540px] min-[768px]:max-w-[720px] min-[992px]:max-w-[960px] min-[1200px]:max-w-[1140px] min-[1400px]:max-w-[1320px]">
          <div className="row">
            <div className="col-lg-12">
              <div className="main-title relative lg-b:mb-[60px] mb-[30px]">
                <h2 className="title font-bold text-gray-800 leading-[1.3125] mt-0 mb-5 !text-5xl xs-b:text-[32px] text-[20px]">
                  Why Become a Seller?
                </h2>
                <p className="font-normal my-0 mx-0 text-gray-700 leading-[1.85]">
                  Becoming a seller on our platform allows you to turn your
                  skills and hobbies into a steady source of income. You can
                  reach a global audience, manage your workload, and work
                  flexibly.
                </p>
              </div>
            </div>
          </div>
          <div className="row">
            <div className="col-lg-4">
              <div className="feature-box flex items-start">
                {/* <FaGlobe className="text-2xl text-[#5bbb7b] mr-3" /> */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-800 mb-2">
                    Global Reach
                  </h3>
                  <p className="text-gray-700 leading-[1.85]">
                    Expand your customer base beyond local boundaries. Our
                    platform connects you with clients from all over the world.
                  </p>
                </div>
              </div>
            </div>
            <div className="col-lg-4">
              <div className="feature-box flex items-start">
                {/* <FaClock className="text-2xl text-[#5bbb7b] mr-3" /> */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-800 mb-2">
                    Flexibility
                  </h3>
                  <p className="text-gray-700 leading-[1.85]">
                    Work at your own pace, choose your own projects, and manage
                    your schedule to achieve the perfect work-life balance.
                  </p>
                </div>
              </div>
            </div>
            <div className="col-lg-4">
              <div className="feature-box flex items-start">
                {/* <FaLock className="text-2xl text-[#5bbb7b] mr-3" /> */}
                <div>
                  <h3 className="text-lg font-semibold text-gray-800 mb-2">
                    Secure Payments
                  </h3>
                  <p className="text-gray-700 leading-[1.85]">
                    Get paid securely and on time with our reliable payment
                    system. Focus on your work while we handle the financials.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="my-11 py-20 bg-white">
        <div className="w-full px-3 mx-auto min-[576px]:max-w-[540px] min-[768px]:max-w-[720px] min-[992px]:max-w-[960px] min-[1200px]:max-w-[1140px] min-[1400px]:max-w-[1320px]">
          <div className="row">
            <div className="col-lg-12">
              <div className="main-title relative lg-b:mb-[60px] mb-[30px]">
                <h2 className="title font-bold text-gray-800 leading-[1.3125] mt-0 mb-5 !text-5xl xs-b:text-[32px] text-[20px]">
                  How It Works
                </h2>
                <p className="font-normal my-0 mx-0 text-gray-700 leading-[1.85]">
                  Getting started as a seller on our platform is simple and
                  straightforward. Follow these steps to set up your seller
                  profile and begin selling:
                </p>
              </div>
            </div>
          </div>
          <div className="row">
            <div className="col-lg-4">
              <div className="step-box">
                <h3 className="text-lg font-semibold text-gray-800 mb-2">
                  Step 1: Create an Account
                </h3>
                <p className="text-gray-700 leading-[1.85]">
                  Sign up for free and create a seller account. Fill out your
                  profile with relevant information and showcase your skills.
                </p>
              </div>
            </div>
            <div className="col-lg-4">
              <div className="step-box">
                <h3 className="text-lg font-semibold text-gray-800 mb-2">
                  Step 2: List Your Services
                </h3>
                <p className="text-gray-700 leading-[1.85]">
                  Create service listings with detailed descriptions, pricing,
                  and delivery times. Add attractive images and samples of your
                  work.
                </p>
              </div>
            </div>
            <div className="col-lg-4">
              <div className="step-box">
                <h3 className="text-lg font-semibold text-gray-800 mb-2">
                  Step 3: Start Selling
                </h3>
                <p className="text-gray-700 leading-[1.85]">
                  Once your services are live, clients can find and hire you.
                  Communicate with clients, deliver high-quality work, and build
                  your reputation.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <AboutArea />
      <Modal open={choosing} onClose={() => setChoosing(false)} title="What will you sell?">
        <div className="grid gap-3">
          <button className="text-left border rounded-xl p-4 hover:border-[#5BBB7B]" onClick={() => become("service")}>
            <p className="font-semibold">Services</p>
            <p className="text-sm text-gray-500">Design, development, writing, tutoring… get hired for your skills.</p>
          </button>
          <button className="text-left border rounded-xl p-4 hover:border-[#5BBB7B]" onClick={() => become("product")}>
            <p className="font-semibold">Products</p>
            <p className="text-sm text-gray-500">Open a store and sell handmade, new or used products.</p>
          </button>
        </div>
      </Modal>
    </>
  );
};

export default BecomeSeller;
