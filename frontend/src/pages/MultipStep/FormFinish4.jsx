import { useContext, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "react-toastify";
import AppContext from "./Context";
import "./styles.module.css";
import newRequest, { getErrorMessage } from "../../utils/newRequest";
import { AuthContext } from "../../context/AuthContext";
import { homePath } from "../../utils/format";
import { t } from "../../i18n";

const clean = (v) => (v === null || v === undefined || v === "" || v === "null" || v === "undefined" ? undefined : v);

const FormFinish = () => {
  const { updateUser } = useContext(AuthContext);
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const { userDetails: ctx } = useContext(AppContext);
  const name = ctx.userDisplayName || ctx.userName || "";

  const userProfile = [
    {
      userEducation: (ctx.userEducation || []).map((e) => ({
        school: e.school,
        degree: e.degree,
        fieldOfStudy: e.areaOfStudy,
        startYear: e.dataSchoolFrom,
        endYear: e.dataSchoolTo,
        description: e.descEducation,
      })),
      userSkills: (ctx.userSkills || []).map((skill) => ({ skill: typeof skill === "string" ? skill : skill?.skill })),
      workExperience: (ctx.workExperience || []).map((w) => ({
        title: w.jobRole,
        company: w.companyName,
        startYear: w.dateWorkFrom,
        endYear: w.dateWorkTo,
        description: w.descWork,
      })),
      userLanguages: (ctx.userLanguages || []).map((l) => ({ language: l.language, proficiency: l.proficiency })),
    },
  ];

  const finish = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = {
        username: clean(ctx.userName),
        displayName: clean(ctx.userDisplayName),
        dob: clean(ctx.userDOB),
        desc: clean(ctx.userDescription),
        gender: clean(ctx.userGender),
        phone: clean(ctx.userPhone),
        isSeller: ctx.isSeller === true || ctx.isSeller === "true",
        userIdType: clean(ctx.userIdType),
        userIdNumber: clean(ctx.userIdNumber),
        userIssuedD: clean(ctx.userIssuedD),
        userExpiredD: clean(ctx.userExpiredD),
        userOccupation: clean(ctx.userOccupation),
        freelancerType: clean(ctx.freelancerType),
        country: clean(ctx.userCountry),
        city: clean(ctx.city),
        state: clean(ctx.state),
        img: clean(ctx.userImg),
        userProfile,
        userStore: {
          storeImg: clean(ctx.storeImg),
          storeName: clean(ctx.userStoreName),
          storeLocation: clean(ctx.userStoreLocation),
          storeCat: clean(ctx.userStoreCategory),
          storeDesc: clean(ctx.userStoreDescription),
        },
      };
      const res = await newRequest.post("/stepper/welcome", data);
      updateUser(res.data);
      toast.success(t("Welcome to FreelySlah!"));
      navigate(homePath(res.data), { replace: true });
    } catch (err) {
      toast.error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="scroll flex flex-col items-center justify-center gap-3 bg-[#F9F9F9] min-h-[84vh]">
        <form onSubmit={finish} className="px-4 md-b:max-w-[700px] text-center">
          <div className="w-full flex items-center justify-center my-5 overflow-hidden ">
            <img
              className="done mx-auto w-40 h-40 z-20"
              src="/static/success.png"
              alt={t("success")}
            />
            <img
              className="done mx-auto w-72 h-64 absolute z-10"
              src="/static/party.png"
              alt={t("success")}
            />
          </div>
          <h2 className="text-lg md-b:text-xl font-bold !text-[#333] !z-30 relative">
            {t("Congratulation")} {name} {t("! You are all set up now 👌")}
          </h2>
          <h4 className="text-xs text-[#00000099]">
            {t("You have completed your profile set up successfully, you can now start using the FreelySlah ✨")}
          </h4>

          <button disabled={saving} className="disabled:opacity-60 border mt-8 w-fit font-bold px-7 py-[5px] text-lg   border-fs-brand !bg-fs-brand  hover:!bg-fs-brand-deep text-white rounded-md   ">
            {saving ? t("Saving…") : t("Finish")}
          </button>

        </form>
      </div>
    </>
  );
};

export default FormFinish;
