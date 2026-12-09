import React, { useState, useEffect, useContext } from "react";
import { MdOutlineEdit } from "react-icons/md";
import { AiOutlinePlus } from "react-icons/ai";
import { MdKeyboardArrowRight } from "react-icons/md";
import Select from "react-select";
import { GoTrash } from "react-icons/go";
import { toast } from "react-toastify";
import { PiPlusBold } from "react-icons/pi";
import { Tooltip } from "react-tooltip";
import { IoLink } from "react-icons/io5";
import { CgProfile } from "react-icons/cg";
import { MdOutlineAddCircleOutline } from "react-icons/md";
import { Link, useNavigate } from "react-router-dom";
import { CiImageOn } from "react-icons/ci";
import CircularProgress from "../Create Service/steps/CircularProgress.jsx";
import upload from "../../utils/upload.js";
import styles from "../Create Service/CreateService.module.css";

import { product } from "../../components/section/product";
import PopularServiceCard from "../../components/section/PopularServiceCard.jsx";
import { AuthContext } from "../../context/AuthContext.jsx";
import newRequest, { getErrorMessage } from "../../utils/newRequest.js";
import { t } from "../../i18n";

const EditMyProfile = () => {
  const { currentUser, updateUser } = useContext(AuthContext);
  const [error, setError] = useState("");

  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState("Overview");

  // Generate an array of years from 1950 to current year
  const currentYear = new Date().getFullYear();
  const years = Array.from(
    { length: currentYear - 1950 + 1 },
    (_, index) => currentYear - index
  );

  // Language section
  const [showAddLanguageModal, setShowAddLanguageModal] = useState(false);
  const [showEditLanguageModal, setShowEditLanguageModal] = useState(false);
  const [languageOptions, setLanguageOptions] = useState([]);
  const [selectedLanguage, setSelectedLanguage] = useState(null);
  const [selectedProficiency, setSelectedProficiency] = useState(null);
  const [editIndex, setEditIndex] = useState(null);
  const [userLanguages, setUserLanguages] = useState([]);

  const fetchLanguageOptions = async () => {
    return [
      { value: "English", label: t("English") },
      { value: "Arabic", label: t("Arabic") },
      { value: "Spanish", label: t("Spanish") },
      { value: "French", label: t("French") },
      { value: "German", label: t("German") },
      { value: "Chinese", label: t("Chinese") },
      { value: "Japanese", label: t("Japanese") },
      // Add more languages as needed
    ];
  };

  const proficiencyOptions = [
    { value: "Beginner", label: t("Beginner") },
    { value: "Conversational", label: t("Conversational") },
    { value: "Fluent", label: t("Fluent") },
    { value: "Native or Bilingual", label: t("Native or Bilingual") },
  ];

  useEffect(() => {
    const getLanguageOptions = async () => {
      const options = await fetchLanguageOptions();
      setLanguageOptions(options);
    };
    getLanguageOptions();
  }, []);

  useEffect(() => {
    if (
      currentUser &&
      currentUser.userProfile &&
      currentUser.userProfile.length > 0
    ) {
      const userLangData = currentUser.userProfile[0].userLanguages || [];
      setUserLanguages(userLangData);
    }
  }, [currentUser]);

  const handleAddLanguage = async () => {
    if (!selectedLanguage || !selectedProficiency) {
      toast.error(t("Please select both language and proficiency level."));
      return;
    }

    const newLanguage = {
      language: selectedLanguage.value,
      proficiency: selectedProficiency.value,
    };

    const updatedLanguages = [...userLanguages, newLanguage];

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userLanguages: updatedLanguages,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserLanguages(updatedLanguages);
      setShowAddLanguageModal(false);
      setSelectedLanguage(null);
      setSelectedProficiency(null);
      toast.success(t("Language added successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to add language"));
    }
  };

  const handleEditLanguage = async () => {
    if (!selectedProficiency) {
      toast.error(t("Please select a proficiency level."));
      return;
    }

    const updatedLanguages = [...userLanguages];
    updatedLanguages[editIndex].proficiency = selectedProficiency.value;

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userLanguages: updatedLanguages,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserLanguages(updatedLanguages);
      setShowEditLanguageModal(false);
      setSelectedProficiency(null);
      setEditIndex(null);
      toast.success(t("Language updated successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to update language"));
    }
  };

  const handleDeleteLanguage = async (index) => {
    const updatedLanguages = [...userLanguages];
    updatedLanguages.splice(index, 1);

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userLanguages: updatedLanguages,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserLanguages(updatedLanguages);
      toast.success(t("Language deleted successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to delete language"));
    }
  };

  const openEditLanguageModal = (index) => {
    setEditIndex(index);
    setSelectedProficiency({
      value: userLanguages[index].proficiency,
      label: userLanguages[index].proficiency,
    });
    setShowEditLanguageModal(true);
  };

  const getAvailableLanguages = () => {
    const addedLanguages = userLanguages.map((lang) => lang.language);
    return languageOptions.filter(
      (option) => !addedLanguages.includes(option.value)
    );
  };
  const customStyles = {
    control: (provided, state) => ({
      ...provided,
      backgroundColor: "#ffffff",
      borderColor: state.isFocused ? "#2525258a" : provided.borderColor,
      boxShadow: state.isFocused ? "0 0 0 1px #2525258a" : provided.boxShadow,
      "&:hover": {
        borderColor: state.isFocused
          ? "#2525258a"
          : provided["&:hover"].borderColor,
      },
    }),
    placeholder: (provided) => ({
      ...provided,
      fontSize: "0.875rem", // Tailwind's text-sm
      color: "#BEB5C3",
    }),
    singleValue: (provided) => ({
      ...provided,
      fontSize: "0.875rem", // Tailwind's text-sm
    }),
    input: (provided) => ({
      ...provided,
      outline: "none",
      border: "none",
    }),
    indicatorSeparator: () => ({
      display: "none",
    }),
    option: (provided, state) => ({
      ...provided,
      backgroundColor: state.isSelected
        ? "#0E9F6E"
        : state.isFocused
        ? "#0E9F6E"
        : null,
      color: state.isSelected || state.isFocused ? "#ffffff" : provided.color,
      "&:hover": {
        backgroundColor: state.isSelected ? "#0E9F6E" : "#0e9f6f8d",
        color: "#ffffff",
      },
    }),
  };

  // Education Section
  const [showAddEducationModal, setShowAddEducationModal] = useState(false);
  const [showEditEducationModal, setShowEditEducationModal] = useState(false);
  const [school, setSchool] = useState("");
  const [startYear, setStartYear] = useState("");
  const [endYear, setEndYear] = useState("");
  const [degree, setDegree] = useState("");
  const [fieldOfStudy, setFieldOfStudy] = useState("");
  const [description, setDescription] = useState("");
  const [editEducationIndex, setEditEducationIndex] = useState(null);
  const [userEducation, setUserEducation] = useState([]);

  useEffect(() => {
    if (
      currentUser &&
      currentUser.userProfile &&
      currentUser.userProfile.length > 0
    ) {
      const userEducationData = currentUser.userProfile[0].userEducation;
      setUserEducation(userEducationData);
    }
  }, [currentUser]);

  const handleAddEducation = async () => {
    if (!school || !startYear || !endYear) {
      toast.error(t("Please enter all required fields."));
      return;
    }

    const newEducation = {
      school,
      startYear,
      endYear,
      degree,
      fieldOfStudy,
      description,
    };

    const updatedEducation = [...userEducation, newEducation];

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userEducation: updatedEducation,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserEducation(updatedEducation);
      setShowAddEducationModal(false);
      setSchool("");
      setStartYear("");
      setEndYear("");
      setDegree("");
      setFieldOfStudy("");
      setDescription("");
      toast.success(t("Education added successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to add education"));
    }
  };

  const handleEditEducation = async () => {
    if (!school || !startYear || !endYear) {
      toast.error(t("Please enter all required fields."));
      return;
    }

    const updatedEducation = [...userEducation];
    updatedEducation[editEducationIndex] = {
      school,
      startYear,
      endYear,
      degree,
      fieldOfStudy,
      description,
    };

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userEducation: updatedEducation,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserEducation(updatedEducation);
      setShowEditEducationModal(false);
      setSchool("");
      setStartYear("");
      setEndYear("");
      setDegree("");
      setFieldOfStudy("");
      setDescription("");
      setEditEducationIndex(null);
      toast.success(t("Education updated successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to update education"));
    }
  };

  const handleDeleteEducation = async (index) => {
    const updatedEducation = [...userEducation];
    updatedEducation.splice(index, 1);

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userEducation: updatedEducation,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserEducation(updatedEducation);
      toast.success(t("Education deleted successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to delete education"));
    }
  };

  const openEditEducationModal = (index) => {
    setEditEducationIndex(index);
    setSchool(userEducation[index].school);
    setStartYear(userEducation[index].startYear);
    setEndYear(userEducation[index].endYear);
    setDegree(userEducation[index].degree);
    setFieldOfStudy(userEducation[index].fieldOfStudy);
    setDescription(userEducation[index].description);

    setShowEditEducationModal(true);
  };
  // Manage Skills
  const [skills, setSkills] = useState([]);
  const [showEditSkillsModal, setShowEditSkillsModal] = useState(false);
  const [newSkill, setNewSkill] = useState("");

  useEffect(() => {
    if (
      currentUser &&
      currentUser.userProfile &&
      currentUser.userProfile.length > 0
    ) {
      const userSkills = currentUser.userProfile[0].userSkills.map(
        (skillObj) => skillObj.skill
      );
      setSkills(userSkills);
    }
  }, [currentUser]);

  const handleAddSkill = async (e) => {
    e.preventDefault();
    if (newSkill.trim()) {
      const updatedSkills = [...skills, newSkill.trim()];

      try {
        const userUpdated = {
          ...currentUser,
          userProfile: [
            {
              ...currentUser.userProfile[0],
              userSkills: updatedSkills.map((skill) => ({ skill })),
            },
          ],
        };

        const res = await newRequest.put(
          `/users/${currentUser._id}`,
          userUpdated
        );
        updateUser(res.data);

        setSkills(updatedSkills);
        setNewSkill("");
        setShowEditSkillsModal(false);
        toast.success(t("Skill added successfully"));
      } catch (err) {
        console.log(err);
        setError(err.response?.data?.message);
        toast.error(error);
      }
    }
  };
  const handleDeleteSkill = async (skillToDelete) => {
    const updatedSkills = skills.filter((skill) => skill !== skillToDelete);

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userSkills: updatedSkills.map((skill) => ({ skill })),
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setSkills(updatedSkills);
      toast.success(t("Skill deleted successfully"));
    } catch (err) {
      console.log(err);
      setError(err.response?.data?.message);
      toast.error(error);
    }
  };
  //Work section
  const [showAddWorkModal, setShowAddWorkModal] = useState(false);
  const [showEditWorkModal, setShowEditWorkModal] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [dateWorkFrom, setDateWorkFrom] = useState("");
  const [dateWorkTo, setDateWorkTo] = useState("");
  const [jobRole, setJobRole] = useState("");
  const [descWork, setDescWork] = useState("");
  const [editWorkIndex, setEditWorkIndex] = useState(null);
  const [workExperience, setWorkExperience] = useState([]);

  useEffect(() => {
    if (
      currentUser &&
      currentUser.userProfile &&
      currentUser.userProfile.length > 0
    ) {
      const userWorkData = currentUser.userProfile[0].workExperience;
      setWorkExperience(userWorkData);
    }
  }, [currentUser]);

  const handleAddWork = async () => {
    if (!companyName || !dateWorkFrom || !dateWorkTo) {
      toast.error(t("Please enter all required fields."));
      return;
    }

    const newWork = {
      title: jobRole,
      company: companyName,
      startYear: dateWorkFrom,
      endYear: dateWorkTo,
      description: descWork,
    };

    const updatedWorkExperience = [...workExperience, newWork];

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            workExperience: updatedWorkExperience,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setWorkExperience(updatedWorkExperience);
      setShowAddWorkModal(false);
      setCompanyName("");
      setDateWorkFrom("");
      setDateWorkTo("");
      setJobRole("");
      setDescWork("");
      toast.success(t("Work experience added successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to add work experience"));
    }
  };

  const handleEditWork = async () => {
    if (!companyName || !dateWorkFrom || !dateWorkTo) {
      toast.error(t("Please enter all required fields."));
      return;
    }

    const updatedWorkExperience = [...workExperience];
    updatedWorkExperience[editWorkIndex] = {
      title: jobRole,
      company: companyName,
      startYear: dateWorkFrom,
      endYear: dateWorkTo,
      description: descWork,
    };

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            workExperience: updatedWorkExperience,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setWorkExperience(updatedWorkExperience);
      setShowEditWorkModal(false);
      setCompanyName("");
      setDateWorkFrom("");
      setDateWorkTo("");
      setJobRole("");
      setDescWork("");
      setEditWorkIndex(null);
      toast.success(t("Work experience updated successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to update work experience"));
    }
  };

  const handleDeleteWork = async (index) => {
    const updatedWorkExperience = [...workExperience];
    updatedWorkExperience.splice(index, 1);

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            workExperience: updatedWorkExperience,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setWorkExperience(updatedWorkExperience);
      toast.success(t("Work experience deleted successfully"));
    } catch (err) {
      console.error(err);
      toast.error(t("Failed to delete work experience"));
    }
  };

  const openEditWorkModal = (index) => {
    setEditWorkIndex(index);
    setCompanyName(workExperience[index].company);
    setDateWorkFrom(workExperience[index].startYear);
    setDateWorkTo(workExperience[index].endYear);
    setJobRole(workExperience[index].title);
    setDescWork(workExperience[index].description);

    setShowEditWorkModal(true);
  };

  // Portfolio Project Section
  const [showAddProjectModal, setShowAddProjectModal] = useState(false);
  const [showEditProjectModal, setShowEditProjectModal] = useState(false);
  const [projectTitle, setProjectTitle] = useState("");
  const [projectRole, setProjectRole] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [images, setImages] = useState([]);
  const [coverImage, setCoverImage] = useState(null);
  const [editingProjectIndex, setEditingProjectIndex] = useState(null);
  const [userProjects, setUserProjects] = useState([]);

  useEffect(() => {
    if (
      currentUser &&
      currentUser.userProfile &&
      currentUser.userProfile.length > 0
    ) {
      const userProjectData = currentUser.userProfile[0].userProjects;
      setUserProjects(userProjectData);
    }
  }, [currentUser]);

  const handleImageUpload = (e) => {
    const newImages = Array.from(e.target.files);
    setImages((prevImages) => [...prevImages, ...newImages]);
  };

  const handleRemoveImage = (index) => {
    const newImages = [...images];
    newImages.splice(index, 1);
    setImages(newImages);
  };

  const handleSetCoverImage = (index) => {
    setCoverImage(index);
  };

  const handleAddProject = async () => {
    if (!projectTitle || !projectDescription || images.length === 0) {
      toast.error(
        t("Please enter all required fields and upload at least one image.")
      );
      return;
    }

    try {
      setUploading(true);

      const uploadedImageURLs = await Promise.all(
        images.map(async (image) => {
          if (image instanceof File) {
            const url = await upload(image, "portfolio");
            return url;
          }
          return image; // If it's already a URL, return it as is
        })
      );

      const newProject = {
        title: projectTitle,
        role: projectRole,
        description: projectDescription,
        images: uploadedImageURLs,
        coverImage: uploadedImageURLs[coverImage] || uploadedImageURLs[0],
      };

      const updatedProjects = [...userProjects, newProject];

      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userProjects: updatedProjects,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserProjects(updatedProjects);
      setShowAddProjectModal(false);
      setProjectTitle("");
      setProjectRole("");
      setProjectDescription("");
      setImages([]);
      setCoverImage(null);
      setUploading(false);
      toast.success(t("Project added successfully"));
    } catch (error) {
      console.error("Error uploading images:", error);
      toast.error(t("Error uploading images. Please try again."));
      setUploading(false);
    }
  };

  const handleEditProject = async () => {
    if (!projectTitle || !projectDescription || images.length === 0) {
      toast.error(
        t("Please enter all required fields and upload at least one image.")
      );
      return;
    }

    try {
      setUploading(true);

      const uploadedImageURLs = await Promise.all(
        images.map(async (image) => {
          if (image instanceof File) {
            const url = await upload(image, "portfolio");
            return url;
          }
          return image.url; // If it's already a URL, return the URL
        })
      );

      const updatedProject = {
        ...userProjects[editingProjectIndex],
        title: projectTitle,
        role: projectRole,
        description: projectDescription,
        images: uploadedImageURLs,
        coverImage: uploadedImageURLs[coverImage] || uploadedImageURLs[0],
      };

      const updatedProjects = [...userProjects];
      updatedProjects[editingProjectIndex] = updatedProject;

      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userProjects: updatedProjects,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserProjects(updatedProjects);
      setShowEditProjectModal(false);
      setEditingProjectIndex(null);
      setProjectTitle("");
      setProjectRole("");
      setProjectDescription("");
      setImages([]);
      setCoverImage(null);
      setUploading(false);
      toast.success(t("Project updated successfully"));
    } catch (error) {
      console.error("Error uploading images:", error);
      toast.error(t("Error uploading images. Please try again."));
      setUploading(false);
    }
  };

  const handleDeleteProject = async (index) => {
    const updatedProjects = [...userProjects];
    updatedProjects.splice(index, 1);

    try {
      const userUpdated = {
        ...currentUser,
        userProfile: [
          {
            ...currentUser.userProfile[0],
            userProjects: updatedProjects,
          },
        ],
      };

      const res = await newRequest.put(
        `/users/${currentUser._id}`,
        userUpdated
      );
      updateUser(res.data);

      setUserProjects(updatedProjects);
      toast.success(t("Project deleted successfully"));
    } catch (error) {
      console.error("Failed to delete project", error);
      toast.error(t("Failed to delete project"));
    }
  };

  const openEditProjectModal = (index) => {
    const project = userProjects[index];
    setProjectTitle(project.title);
    setProjectRole(project.role);
    setProjectDescription(project.description);
    setImages(project.images.map((url) => ({ url })));
    setCoverImage(project.images.indexOf(project.coverImage));
    setEditingProjectIndex(index);
    setShowEditProjectModal(true);
  };

  //Occupation title
  const [showEditOccupationTitleModal, setShowEditOccupationTitleModal] =
    useState(false);

  // Function to handle occupation title update
  const handleEditOccupationTitle = async (e) => {
    e.preventDefault();
    const formData = new FormData(e.target);
    const { userOccupation } = Object.fromEntries(formData);

    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, {
        userOccupation,
      });
      updateUser(res.data);
      setShowEditOccupationTitleModal(false);
      navigate("/editmyprofile");
      toast.success(t("Occupation title updated successfully"));
    } catch (err) {
      console.log(err);
      toast.error(getErrorMessage(err));
    }
  };

  // budget section
  const [showEditBudgetModal, setShowEditBudgetModal] = useState(false);
  const [hourlyRateFrom, setHourlyRateFrom] = useState(currentUser.hourlyRateFrom || 0);
  const [hourlyRateTo, setHourlyRateTo] = useState(currentUser.hourlyRateTo || 0);

  // Temporary state for modal
  const [tempHourlyRateFrom, setTempHourlyRateFrom] = useState(hourlyRateFrom);
  const [tempHourlyRateTo, setTempHourlyRateTo] = useState(hourlyRateTo);

  const openEditBudgetModal = () => {
    setTempHourlyRateFrom(hourlyRateFrom);
    setTempHourlyRateTo(hourlyRateTo);
    setShowEditBudgetModal(true);
  };

  const handleSaveBudget = async () => {
    const from = Number(tempHourlyRateFrom) || 0;
    const to = Number(tempHourlyRateTo) || 0;
    if (to && from > to) return toast.error(t("The minimum rate must be lower than the maximum."));
    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, { hourlyRateFrom: from, hourlyRateTo: to });
      updateUser(res.data);
      setHourlyRateFrom(from);
      setHourlyRateTo(to);
      toast.success(t("Hourly rate updated"));
      setShowEditBudgetModal(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
    return undefined;
  };

  //profile description
  const [showEditProfileDescriptionModal, setShowEditProfileDescriptionModal] =
    useState(false);

  const handleEditProfileDescription = async (e) => {
    e.preventDefault();

    const formData = new FormData(e.target);
    const { desc } = Object.fromEntries(formData);

    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, {
        desc,
      });
      updateUser(res.data);
      setShowEditProfileDescriptionModal(false);
      navigate("/editmyprofile");
      toast.success(t("Profile description updated successfully"));
    } catch (err) {
      console.log(err);
      toast.error(getErrorMessage(err));
    }
  };

  // Hours per week section
  const [showEditAvailabilityModal, setShowEditAvailabilityModal] =
    useState(false);
  const [availability, setAvailability] = useState(currentUser.availability || "More than 30 hrs/week");
  const [tempAvailability, setTempAvailability] = useState(availability);

  const handleEditAvailability = async () => {
    try {
      const res = await newRequest.put(`/users/${currentUser._id}`, { availability: tempAvailability });
      updateUser(res.data);
      setAvailability(tempAvailability);
      toast.success(t("Availability updated"));
      setShowEditAvailabilityModal(false);
    } catch (err) {
      toast.error(getErrorMessage(err));
    }
  };

  //profile image
  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [newProfileImage, setNewProfileImage] = useState(null);
  const [uploading, setUploading] = useState(false);

  // Online/offline status state
  const [isOnline, setIsOnline] = useState(currentUser.isOnline);

  const handleImageUploadProfile = async (e) => {
    const file = e.target.files[0];
    if (
      file &&
      (file.type === "image/jpeg" || file.type === "image/png") &&
      file.size <= 10 * 1024 * 1024
    ) {
      setNewProfileImage(file);
    } else {
      toast.error(t("Please upload a valid image (JPEG/PNG) under 10MB."));
    }
  };

  const handleSaveProfileImage = async (e) => {
    e.preventDefault();

    try {
      setUploading(true);
      const imageUrl = await upload(newProfileImage, "avatars");
      const res = await newRequest.put(`/users/${currentUser._id}`, {
        isOnline,
        img: imageUrl,
      });
      updateUser(res.data);
      setShowEditProfileModal(false);
      setNewProfileImage(null);
      navigate("/editmyprofile");
      toast.success(t("updated profile successfully"));
    } catch (err) {
      console.log("Error uploading image:", err);
      toast.error(getErrorMessage(err));
      toast.error(t("Error uploading image. Please try again."));
    } finally {
      setUploading(false);
    }
  };
  const renderContent = () => {
    switch (activeSection) {
      case "Overview":
        return (
          <>
            {/* Profile Overview Section */}
            <div className="mb-6 border-b border-[#D9D9D9] pb-7">
              <div className="flex items-center justify-between flex-wrap mb-3">
                <div className="flex flex-1 items-center justify-start">
                  <h3 className="text-2xl font-medium me-2">
                    <input
                      type="text"
                      className="flex-1 z-10 w-full border border-gray-300 p-2 rounded-md focus:outline-none focus:border-green-500 border-none outline-none text-xl font-medium overflow-ellipsis whitespace-nowrap"
                      defaultValue={currentUser.userOccupation}
                      value={currentUser.userOccupation}
                      readOnly
                    />
                  </h3>
                  <button
                    onClick={() => {
                      setShowEditOccupationTitleModal(true);
                    }}
                    className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                  >
                    <MdOutlineEdit />
                  </button>
                </div>
                <div className="flex items-center mb-4 flex-wrap">
                  <span className="font-medium text-lg">
                    {hourlyRateFrom} {t("DA -")} {hourlyRateTo} {t("DA /hr")}
                  </span>
                  <button
                    onClick={openEditBudgetModal}
                    className="mx-2 text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                  >
                    <MdOutlineEdit />
                  </button>
                  <button className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2">
                    <IoLink />
                  </button>
                </div>
              </div>
              <div className="flex items-start flex-wrap mb-4">
                <p className="text-gray-600 flex-1">{currentUser.desc}</p>
                <button
                  onClick={() => {
                    setShowEditProfileDescriptionModal(true);
                  }}
                  className="mx-2 text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                >
                  <MdOutlineEdit />
                </button>
              </div>
            </div>

            {/* Skills section */}
            <div className="mb-6 border-b border-[#D9D9D9] pb-7">
              <label className="block text-gray-800 text-2xl font-medium mb-3">
                {t("Skills")}
              </label>
              <div className="flex flex-wrap gap-2">
                {skills.map((skill) => (
                  <span
                    key={skill}
                    className="flex items-center py-0 px-[14px] bg-gray-200 text-sm text-[#000] rounded-full border"
                  >
                    {skill}
                    <button
                      onClick={() => handleDeleteSkill(skill)}
                      className="ms-2 text-[#676767] text-xl"
                    >
                      &times;
                    </button>
                  </span>
                ))}
                <button
                  onClick={() => setShowEditSkillsModal(true)}
                  className="text-[#209211] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9]"
                >
                  <MdOutlineEdit />
                </button>
              </div>
            </div>
          </>
        );
      case "Portfolio":
        return (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 mb-6">
              {userProjects.map((item, i) => (
                <div key={i}>
                  <div className="relative group">
                    <div className="overflow-hidden relative text-transparent transition-all duration-300 ease-linear w-full align-middle">
                      <img
                        height={247}
                        width={311}
                        className="w-full hover:scale-110 transform transition-all duration-300 ease-linear hover:rotate-3 rounded-2xl shadow-xl"
                        src={item.coverImage}
                      />
                    </div>
                    <div className="absolute top-0 end-0 w-full h-full space-x-4 rtl:space-x-reverse group-hover:bg-[#17171795] px-2 py-2 items-center justify-center hidden group-hover:flex cursor-pointer z-10 rounded-2xl shadow-xl">
                      <button
                        onClick={() => openEditProjectModal(i)}
                        className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-xl p-[6px] hover:bg-[#0E9F6E] hover:text-white bg-white"
                      >
                        <MdOutlineEdit />
                      </button>
                      <button
                        onClick={() => handleDeleteProject(i)}
                        className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#0E9F6E] text-xl p-[6px] hover:bg-[#0E9F6E] hover:text-white bg-white"
                      >
                        <GoTrash />
                      </button>
                    </div>
                  </div>
                  <h4 className="text-sm font-semibold mt-2 text-[#0E9F6E] overflow-hidden overflow-ellipsis whitespace-nowrap">
                    {item.title}
                  </h4>
                </div>
              ))}
              <div className="flex items-center justify-center border-[#D9D9D9] border-2 p-4 cursor-pointer w-64 h-48 bg-[#F1F1F1] rounded-lg text-sm">
                <div
                  onClick={() => setShowAddProjectModal(true)}
                  className="w-full h-full text-center cursor-pointer flex flex-col items-center justify-center"
                >
                  <MdOutlineAddCircleOutline size={38} className="mb-2" />
                  <span>
                    {t("Add a new portfolio project")}{" "}
                    <span className="text-[#0E9F6E] cursor-pointer font-medium">
                      {t("here")}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          </>
        );
      case "Services":
        return (
          <>
            {/* Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 mb-6">
              {product.map((item, i) => (
                <div key={i} className="relative group">
                  <PopularServiceCard data={item} className="rounded-4xl" />
                  <div className="absolute top-0 end-0 w-full h-[41%] space-x-4 rtl:space-x-reverse bg-[#17171795] px-2 py-2 items-center justify-center hidden group-hover:flex cursor-pointer z-10 shadow-sm">
                    <button className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-xl p-[6px] hover:bg-[#0E9F6E] hover:text-white  bg-white">
                      <MdOutlineEdit />
                    </button>
                    <button className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#0E9F6E] text-xl p-[6px] hover:bg-[#0E9F6E] hover:text-white bg-white">
                      <GoTrash />
                    </button>
                  </div>
                </div>
              ))}
              <div className="flex items-center justify-center border-[#D9D9D9] border-2 p-4 cursor-pointer w-64 h-48 bg-[#F1F1F1] rounded-lg text-sm">
                <Link
                  to="/createservice"
                  className="w-full h-full text-center cursor-pointer flex flex-col items-center justify-center"
                >
                  <MdOutlineAddCircleOutline size={38} className="mb-2" />
                  <span>
                    {t("Add a new service")}{" "}
                    <span className="text-[#0E9F6E] cursor-pointer font-medium">
                      {t("here")}
                    </span>
                  </span>
                </Link>
              </div>
            </div>
          </>
        );
      case "Resume":
        return (
          <>
            {/* Education Section */}
            <div className="mt-6 w-full border-b border-[#D9D9D9]">
              <div className="flex justify-between items-center w-full mb-5">
                <h2 className="text-lg md:text-xl font-bold text-[#333]">
                  {t("Education")}
                </h2>
                <button
                  onClick={() => setShowAddEducationModal(true)}
                  className="text-[#0E9F6E] flex items-center justify-center border rounded-full border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white"
                >
                  <PiPlusBold />
                </button>
              </div>
              <div className="w-full mx-auto mt-5">
                {userEducation.length > 0 ? (
                  <div>
                    {userEducation.map((edu, index) => (
                      <div
                        key={index}
                        className="flex justify-between items-center mb-2"
                      >
                        <div className="relative w-full">
                          <div className="ps-[50px] relative">
                            <div className="bg-[#f1fcfa] rounded-full text-[11px] font-bold h-[30px] leading-[30px] start-0 absolute text-center w-[30px] text-[#5bbb7b] before:absolute before:content-[''] before:border-s before:border-dashed before:border-[#5bbb7b] before:bottom-0 before:h-[140px] before:start-[15px] before:top-[40px] before:w-[1px]">
                              {/* Cool animation here */}
                              <div className="animation-circle"></div>
                            </div>
                            <div className="relative mb-[40px]">
                              <div className="xl-b:absolute xl-b:end-0 mb-[15px] relative">
                                <div className="flex flex-wrap">
                                  <button
                                    className="bg-[#e0f4f1] rounded-[4px] text-[#0E9F6E] h-[40px] leading-[45px] text-center w-[40px] me-2 cursor-pointer transition-all duration-300 ease-linear flex justify-center items-center"
                                    id="edit"
                                    onClick={() =>
                                      openEditEducationModal(index)
                                    }
                                  >
                                    <Tooltip
                                      anchorSelect="#edit"
                                      className="ui-tooltip"
                                    >
                                      {t("Edit")}
                                    </Tooltip>
                                    <MdOutlineEdit className="text-xl" />
                                  </button>
                                  <button
                                    className="bg-[#e0f4f1] rounded-[4px] text-[#0E9F6E] h-[40px] leading-[45px] text-center w-[40px] cursor-pointer transition-all duration-300 ease-linear flex justify-center items-center"
                                    id="delete"
                                    onClick={() => handleDeleteEducation(index)}
                                  >
                                    <Tooltip
                                      anchorSelect="#delete"
                                      className="ui-tooltip"
                                    >
                                      {t("Delete")}
                                    </Tooltip>
                                    <GoTrash className="text-xl" />
                                  </button>
                                </div>
                              </div>
                              <span className="bg-[#e0f4f1] rounded-full inline-block text-[13px] py-[5px] px-[20px] text-[#222] font-medium leading-[28px]">
                                {edu.startYear} - {edu.endYear}
                              </span>
                              <h5 className="mt-4 text-[17px] font-medium text-[#222] leading-[1.3125] mb-2">
                                {edu.degree}
                              </h5>
                              <h6 className="text-thm text-[#5bbb7b] text-[15px] font-medium leading-[1.3125] mt-0 mb-2">
                                {edu.school}
                              </h6>
                              <p className="my-0 me-[15px] text-[#6b7177] leading-[1.85] font-normal">
                                {edu.description}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>{t("No education added")}</p>
                )}
              </div>
            </div>

            {/* Work & Experience Section */}
            <div className="mt-6 w-full border-b border-[#D9D9D9]">
              <div className="flex justify-between items-center w-full mb-5">
                <h2 className="text-lg md:text-xl font-bold text-[#333]">
                  {t("Work & Experience")}
                </h2>
                <button
                  onClick={() => setShowAddWorkModal(true)}
                  className="text-[#0E9F6E] flex items-center justify-center border rounded-full border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white"
                >
                  <PiPlusBold />
                </button>
              </div>
              <div className="w-full mx-auto mt-5">
                {workExperience.length > 0 ? (
                  <div>
                    {workExperience.map((wrk, index) => (
                      <div
                        key={index}
                        className="flex justify-between items-center mb-2"
                      >
                        <div className="relative w-full">
                          <div className="ps-[50px] relative">
                            <div className="bg-[#0E9F6E] rounded-full text-[11px] font-bold h-[30px] leading-[30px] start-0 absolute text-center w-[30px] text-[#5bbb7b] before:absolute before:content-[''] before:border-s before:border-dashed before:border-[#5bbb7b] before:bottom-0 before:h-[140px] before:start-[15px] before:top-[40px] before:w-[1px]">
                              {/* Cool animation here */}
                              <div className="animation-circle2"></div>
                            </div>
                            <div className="relative mb-[40px]">
                              <div className="xl-b:absolute xl-b:end-0 mb-[15px] relative">
                                <div className="flex flex-wrap">
                                  <button
                                    className="bg-[#e0f4f1] rounded-[4px] text-[#0E9F6E] h-[40px] leading-[45px] text-center w-[40px] me-2 cursor-pointer transition-all duration-300 ease-linear flex justify-center items-center"
                                    id={`edit-${index}`}
                                    onClick={() => openEditWorkModal(index)}
                                  >
                                    <Tooltip
                                      anchorSelect={`#edit-${index}`}
                                      className="ui-tooltip"
                                    >
                                      {t("Edit")}
                                    </Tooltip>
                                    <MdOutlineEdit className="text-xl" />
                                  </button>
                                  <button
                                    className="bg-[#e0f4f1] rounded-[4px] text-[#0E9F6E] h-[40px] leading-[45px] text-center w-[40px] cursor-pointer transition-all duration-300 ease-linear flex justify-center items-center"
                                    id={`delete-${index}`}
                                    onClick={() => handleDeleteWork(index)}
                                  >
                                    <Tooltip
                                      anchorSelect={`#delete-${index}`}
                                      className="ui-tooltip"
                                    >
                                      {t("Delete")}
                                    </Tooltip>
                                    <GoTrash className="text-xl" />
                                  </button>
                                </div>
                              </div>
                              <span className="bg-[#e0f4f1] rounded-full inline-block text-[13px] py-[5px] px-[20px] text-[#222] font-medium leading-[28px]">
                                {wrk.startYear} - {wrk.endYear}
                              </span>
                              <h5 className="mt-4 text-[17px] font-medium text-[#222] leading-[1.3125] mb-2">
                                {wrk.title}
                              </h5>
                              <h6 className="text-thm text-[#5bbb7b] text-[15px] font-medium leading-[1.3125] mt-0 mb-2">
                                {wrk.company}
                              </h6>
                              <p className="my-0 me-[15px] text-[#6b7177] leading-[1.85] font-normal">
                                {wrk.description}
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p>{t("No Work added")}</p>
                )}
              </div>
            </div>
          </>
        );
      default:
        return null;
    }
  };
  return (
    <div className="min-h-screen bg-white p-6">
      <div className="max-w-7xl mx-auto bg-white rounded-lg px-6">
        <div className="p-6">
          {/* Profile Overview */}
          <div className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7 mb-7 flex items-center justify-between">
            <div className="flex items-center">
              <div className="relative">
                <img
                  src={currentUser.img || "/static/images/avatar/Image.jpg"}
                  alt={t("Profile")}
                  className="w-28 h-28 rounded-full me-4"
                />
                <span
                  className={`absolute top-[8px] start-[8px] w-4 h-4 rounded-full border-[3px] !border-white ${
                    currentUser.isOnline ? "bg-green-500" : "bg-red-500"
                  }`}
                ></span>
                <button
                  className="absolute bottom-0 end-0 text-[#0E9F6E] flex items-center justify-center border rounded-full border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                  onClick={() => setShowEditProfileModal(true)}
                >
                  <MdOutlineEdit />
                </button>
              </div>
              <div>
                <h2 className="text-4xl font-semibold mb-4">
                  {currentUser.fname} {currentUser.lname[0]}.
                </h2>
                <div className="text-gray-600 flex items-center">
                  <i className="fas fa-map-marker-alt me-2"></i>
                  <span>
                    {currentUser.state}, {currentUser.country} {t("– 4:42 pm local time")}
                  </span>
                  {/* <span>Ain Defla, Algeria – 4:42 pm local time</span> */}
                </div>
              </div>
            </div>
            <div className="flex items-center">
              <button className="text-[#0E9F6E] border border-[#0E9F6E] rounded-full py-2 px-4 me-2">
                {t("See public view")}
              </button>
              <a
                href="/settings/profile-settings"
                className="bg-[#0E9F6E] text-white rounded-full py-2 px-4"
              >
                {t("Profile settings")}
              </a>
            </div>
          </div>

          {/* Profile Details */}
          <div className="bg-white shadow-sm border border-[#D9D9D9] rounded-2xl p-7">
            <div className="flex">
              {/* Left Column */}
              <div className="w-1/4 pe-6 border-e border-[#D9D9D9]">
                <div className="mb-6 border-b pb-7 border-[#D9D9D9] ">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-medium">{t("View profile")}</h3>
                    <a
                      className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2"
                      href="/settings/profile-settings"
                    >
                      <MdOutlineEdit />
                    </a>
                  </div>
                  <div className="bg-[#0E9F6E] text-white font-medium flex justify-between items-center text-start py-2 rounded-lg px-4">
                    <h4>{t("All work")}</h4>
                    <MdKeyboardArrowRight />
                  </div>
                </div>

                {/* Hours per week section */}
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-lg font-medium">{t("Hours per week")}</h3>
                    <button
                      onClick={() => {
                        setTempAvailability(availability);
                        setShowEditAvailabilityModal(true);
                      }}
                      className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] "
                    >
                      <MdOutlineEdit />
                    </button>
                  </div>
                  <div className="flex items-center">
                    <span>{availability}</span>
                  </div>
                </div>

                {/* Languages Section */}
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg font-medium ">{t("Languages")}</h3>
                    <button
                      onClick={() => setShowAddLanguageModal(true)}
                      className="text-[#0E9F6E] flex items-center justify-center border rounded-full border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white"
                    >
                      <AiOutlinePlus />
                    </button>
                  </div>
                  <div className="ps-1 w-full max-w-[450px] mx-auto mt-1">
                    {userLanguages.length > 0 ? (
                      <div className="text-sm w-full ">
                        {userLanguages.map((lang, index) => (
                          <div
                            key={index}
                            className="flex justify-between items-center mb-2"
                          >
                            <div>
                              <p className="font-semibold">
                                {lang.language}:{" "}
                                <span className="text-[#676767] font-normal">
                                  {lang.proficiency}
                                </span>
                              </p>
                            </div>
                            <div className="flex items-center">
                              <button
                                onClick={() => openEditLanguageModal(index)}
                                className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white me-2"
                              >
                                <MdOutlineEdit />
                              </button>
                              <button
                                onClick={() => handleDeleteLanguage(index)}
                                className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white"
                              >
                                <GoTrash />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p>{t("No languages added")}</p>
                    )}
                  </div>
                </div>

                {/* Education Section */}
                <div className="mb-6">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-lg font-medium ">{t("Education")}</h3>
                    <button
                      onClick={() => setShowAddEducationModal(true)}
                      className="text-[#0E9F6E] flex items-center justify-center border rounded-full border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white"
                    >
                      <PiPlusBold />
                    </button>
                  </div>
                  <div className="ps-1 w-full max-w-[450px] mx-auto mt-1">
                    <div className="w-full mx-auto">
                      {userEducation.length > 0 ? (
                        <div>
                          {userEducation.map((edu, index) => (
                            <div
                              key={index}
                              className="flex justify-between flex-wrap items-center mb-2 pe-2"
                            >
                              <div className="flex flex-col w-[80%]">
                                <div className="flex flex-wrap w-full text-md">
                                  <p className="font-semibold">
                                    {edu.school}:{" "}
                                  </p>
                                  <p className="ps-1">{edu.degree}</p>
                                </div>
                                <p className="text-[#676767] font-normal">
                                  {edu.startYear} - {edu.endYear}
                                </p>
                              </div>
                              <div className="relative w-[20%]">
                                <div className="flex items-center">
                                  <button
                                    onClick={() =>
                                      openEditEducationModal(index)
                                    }
                                    className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white me-2"
                                  >
                                    <MdOutlineEdit />
                                  </button>
                                  <button
                                    onClick={() => handleDeleteEducation(index)}
                                    className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#0E9F6E] p-1 hover:bg-[#0E9F6E] hover:text-white"
                                  >
                                    <GoTrash />
                                  </button>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p>{t("No education added")}</p>
                      )}
                    </div>
                  </div>

                  {/* <div className="flex items-center mb-2">
                    <span>Codecademy: Front-End Engineer 2022-2023</span>
                    <button className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2">
                      <MdOutlineEdit />
                    </button>
                  </div>
                  <div className="flex items-center">
                    <span>
                      University of Djillali Bounaama: Bachelor of Computer
                      Applications 2020-2024
                    </span>
                    <button className="text-[#0E9F6E] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9] me-2">
                      <MdOutlineEdit />
                    </button>
                  </div> */}
                </div>

                {/* Linked Accounts Section */}
                <div>
                  <h3 className="text-lg font-medium mb-4">{t("Linked accounts")}</h3>

                  <div className="bg-[#F9F9F9] p-4 rounded-2xl mb-6">
                    <div className="flex  mb-4 flex-col border-b border-[#D9D9D9] pb-4">
                      <div className="flex-1">
                        <div className="flex justify-between items-center">
                          <div className="text-lg font-medium">
                            {t("GitHub")}
                            <span className="text-xs ms-2 text-gray-500">
                              {t("Since 2022")}
                            </span>
                            <div className="text-sm text-gray-600 mt-0	">
                              {t("Abdelkarim Douadjia")}
                            </div>
                          </div>

                          <img
                            src="/static/images/avatar/Image.jpg"
                            alt={t("img_github")}
                            className="w-8 h-8 rounded-full"
                          />
                        </div>

                        <a
                          href="https://github.com/yourprofile"
                          className="text-gray-500 flex items-center mt-5 mb-3"
                        >
                          <IoLink />
                          <span className="ms-2 text-[#0E9F6E]">
                            {t("View profile")}
                          </span>
                        </a>
                        <div className=" text-gray-500 flex items-center">
                          <CgProfile />{" "}
                          <span className="ms-2">{t("75 followers")}</span>
                        </div>
                      </div>
                      <button className="flex items-center justify-start mt-3 text-gray-500 underline">
                        {t("Unlink")}
                      </button>
                    </div>

                    <div className="flex  mb-4 flex-col">
                      <div className="flex-1">
                        <div className="flex justify-between items-center">
                          <div className="text-lg font-medium">
                            {t("StackOverflow")}
                            <div className="text-sm text-gray-600 mt-0	">
                              {t("Abdelkarim DOUADJIA")}
                            </div>
                          </div>

                          <img
                            src="/static/images/avatar/Image.jpg"
                            alt={t("img_github")}
                            className="w-8 h-8 rounded-full"
                          />
                        </div>

                        <a
                          href="https://github.com/yourprofile"
                          className="text-gray-500 flex items-center mt-5"
                        >
                          <IoLink />
                          <span className="ms-2 text-[#0E9F6E]">
                            {t("View profile")}
                          </span>
                        </a>
                      </div>
                      <button className="flex items-center justify-start mt-3 text-gray-500 underline">
                        {t("Unlink")}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="w-3/4 ps-6">
                <div className="flex justify-around mb-6 border-[#D9D9D9] border-b">
                  <button
                    className={`px-4 py-2 ${
                      activeSection === "Overview"
                        ? "text-[#0E9F6E] border-b border-[#0E9F6E] font-medium z-10"
                        : "text-gray-[#D9D9D9]"
                    }`}
                    onClick={() => setActiveSection("Overview")}
                  >
                    {t("Overview")}
                  </button>
                  <button
                    className={`px-4 py-2 ${
                      activeSection === "Portfolio"
                        ? "text-[#0E9F6E] border-b border-[#0E9F6E] font-medium z-10"
                        : "text-gray-[#D9D9D9]"
                    }`}
                    onClick={() => setActiveSection("Portfolio")}
                  >
                    {t("Portfolio")}
                  </button>
                  <button
                    className={`px-4 py-2 ${
                      activeSection === "Services"
                        ? "text-[#0E9F6E] border-b border-[#0E9F6E] font-medium z-10"
                        : "text-gray-[#D9D9D9]"
                    }`}
                    onClick={() => setActiveSection("Services")}
                  >
                    {t("Services")}
                  </button>
                  <button
                    className={`px-4 py-2 ${
                      activeSection === "Resume"
                        ? "text-[#0E9F6E] border-b border-[#0E9F6E] font-medium z-10"
                        : "text-gray-[#D9D9D9]"
                    }`}
                    onClick={() => setActiveSection("Resume")}
                  >
                    {t("Resume")}
                  </button>
                </div>
                <div>{renderContent()}</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Add Language Modal */}
      {showAddLanguageModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50 ">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Add Language")}</h3>
              <button
                onClick={() => {
                  setSelectedLanguage(null);
                  setSelectedProficiency(null);
                  setShowAddLanguageModal(false);
                }}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="mb-4">
              <label>{t("Language")}</label>
              <Select
                options={getAvailableLanguages()}
                value={selectedLanguage}
                onChange={setSelectedLanguage}
                styles={customStyles}
                className=" w-full"
              />
            </div>
            <div className="mb-4">
              <label>{t("Proficiency")}</label>
              <Select
                options={proficiencyOptions}
                value={selectedProficiency}
                styles={customStyles}
                onChange={setSelectedProficiency}
              />
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setSelectedLanguage(null);
                  setSelectedProficiency(null);
                  setShowAddLanguageModal(false);
                }}
                className="px-4 py-2  me-2 text-[#0E9F6E] "
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleAddLanguage}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Language Modal */}
      {showEditLanguageModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50 ">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-semibold">{t("Edit Language")}</h3>
              <button
                onClick={() => {
                  setSelectedLanguage(null);
                  setSelectedProficiency(null);
                  setShowEditLanguageModal(false);
                }}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="mb-4">
              <label>{t("Proficiency")}</label>
              <Select
                options={proficiencyOptions}
                value={selectedProficiency}
                onChange={setSelectedProficiency}
                styles={customStyles}
                className="w-full"
              />
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setSelectedLanguage(null);
                  setSelectedProficiency(null);
                  setShowEditLanguageModal(false);
                }}
                className="px-4 py-2  me-2 text-[#0E9F6E] "
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleEditLanguage}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Education Modal */}
      {showAddEducationModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50 ">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Add education")}</h3>
              <button
                onClick={() => setShowAddEducationModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-x-auto min-h-[400px]">
              <div className="mb-7">
                <label>{t("School")}</label>
                <input
                  type="text"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
             focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Djillali Bounama University")}
                />
              </div>
              <div className="flex justify-between flex-wrap w-full text-start mb-7">
                {/* Date Start Input */}
                <div className="w-[44%] mt-1 leading-normal">
                  <label htmlFor="date_start">{t("Dates Attended (Optional)")}</label>
                  <select
                    id="date_start"
                    name="date_start"
                    className="block w-full input focus:outline-none focus:border-[#2525258a]  focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    value={startYear}
                    onChange={(e) => setStartYear(e.target.value)}
                  >
                    <option value="">{t("from")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-[44%] mt-1 leading-normal">
                  <label
                    htmlFor="date_end"
                    className="text-[#344054] bg-[#ffffff] text-xs font-normal mb-1 inline-block"
                  ></label>
                  <select
                    id="date_end"
                    name="date_end"
                    className="block w-full input focus:outline-none focus:border-[#2525258a] focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    onChange={(e) => setEndYear(e.target.value)}
                    value={endYear}
                  >
                    <option value="">{t("To (or expected graduation year)")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-between flex-wrap w-full text-start mb-7">
                <div className="w-[44%] mt-1 leading-normal">
                  <label className="mb-4">{t("Degree (Optional)")}</label>
                  <input
                    type="text"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
             focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3]"
                    placeholder={t("Ex: Master of Philosophy (MPhil)")}
                  />
                </div>

                <div className="w-[44%] mt-1 leading-normal">
                  <label>{t("Area of Study (Optional)")}</label>
                  <input
                    type="text"
                    value={fieldOfStudy}
                    onChange={(e) => setFieldOfStudy(e.target.value)}
                    className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
             focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3]"
                    placeholder={t("Ex: Computer Science")}
                  />
                </div>
              </div>

              <div className="flex flex-col w-full text-start !h-24">
                <label htmlFor="descEducation">{t("Description (Optional)")}</label>
                <textarea
                  name="descEducation"
                  id="descEducation"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="block w-full !h-96 input focus:outline-none focus:border-[#2525258a] bg-white focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] !p-2 !h-24`}"
                  placeholder={t("Description")}
                ></textarea>
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setSchool("");
                  setStartYear("");
                  setEndYear("");
                  setDegree("");
                  setFieldOfStudy("");
                  setDescription("");
                  setShowAddEducationModal(false);
                }}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleAddEducation}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Education Modal */}
      {showEditEducationModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50 ">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Edit education")}</h3>
              <button
                onClick={() => setShowEditEducationModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-x-auto min-h-[400px]">
              <div className="mb-7">
                <label>{t("School")}</label>
                <input
                  type="text"
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
             focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Djillali Bounama University")}
                  required
                />
              </div>
              <div className="flex justify-between flex-wrap w-full text-start mb-7">
                {/* Date Start Input */}
                <div className="w-[44%] mt-1 leading-normal">
                  <label htmlFor="date_start">{t("Dates Attended (Optional)")}</label>
                  <select
                    id="date_start"
                    name="date_start"
                    className="block w-full input focus:outline-none focus:border-[#2525258a]  focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    value={startYear}
                    onChange={(e) => setStartYear(e.target.value)}
                  >
                    <option value="">{t("from")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-[44%] mt-1 leading-normal">
                  <label
                    htmlFor="date_end"
                    className="text-[#344054] bg-[#ffffff] text-xs font-normal mb-1 inline-block"
                  ></label>
                  <select
                    id="date_end"
                    name="date_end"
                    className="block w-full input focus:outline-none focus:border-[#2525258a] focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    onChange={(e) => setEndYear(e.target.value)}
                    value={endYear}
                  >
                    <option value="">{t("To (or expected graduation year)")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-between flex-wrap w-full text-start mb-7">
                <div className="w-[44%] mt-1 leading-normal">
                  <label className="mb-4">{t("Degree (Optional)")}</label>
                  <input
                    type="text"
                    value={degree}
                    onChange={(e) => setDegree(e.target.value)}
                    className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
             focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3]"
                    placeholder={t("Ex: Master of Philosofy (MPhil)")}
                  />
                </div>

                <div className="w-[44%] mt-1 leading-normal">
                  <label>{t("Area of Study (Optional)")}</label>
                  <input
                    type="text"
                    value={fieldOfStudy}
                    onChange={(e) => setFieldOfStudy(e.target.value)}
                    className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
             focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3]"
                    placeholder={t("Ex: Computer Science")}
                  />
                </div>
              </div>

              <div className="flex flex-col w-full text-start !h-24">
                <label htmlFor="descEducation">{t("Description (Optional)")}</label>
                <textarea
                  name="descEducation"
                  id="descEducation"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="block w-full !h-96 input focus:outline-none focus:border-[#2525258a] bg-white focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] !p-2 !h-24`}"
                  placeholder={t("Description")}
                ></textarea>
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setSchool("");
                  setStartYear("");
                  setEndYear("");
                  setDegree("");
                  setFieldOfStudy("");
                  setDescription("");
                  setShowEditEducationModal(false);
                }}
                className="px-4 py-2  me-2 text-[#0E9F6E] "
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleEditEducation}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Skills Modal Done */}
      {showEditSkillsModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50 ">
          <form
            onSubmit={handleAddSkill}
            className="bg-white rounded-xl shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Add Skill")}</h3>
              <button
                onClick={() => {
                  setNewSkill("");
                  setShowEditSkillsModal(false);
                }}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-x-auto min-h-fit">
              <div className="mb-7 ">
                <input
                  type="text"
                  className="block p-2 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                   focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3] text-gray-600"
                  //defaultValue={skills}
                  name="userSkills"
                  value={newSkill}
                  onChange={(e) => setNewSkill(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setNewSkill("");
                  setShowEditSkillsModal(false);
                }}
                className="px-4 py-2  me-2 text-[#0E9F6E] "
              >
                {t("Cancel")}
              </button>
              <button
                type="submit"
                className="px-5 py-2 !bg-[#0E9F6E] !text-white rounded-3xl hover:!bg-[#046c4e]"
              >
                {t("Add")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Work Modal */}
      {showAddWorkModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Add Work")}</h3>
              <button
                onClick={() => setShowAddWorkModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-y-auto max-h-[400px]">
              <div className="mb-7">
                <label>{t("Company name")}</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Google")}
                />
              </div>
              <div className="flex justify-between flex-wrap w-full text-start mb-7">
                {/* Date Start Input */}
                <div className="w-[44%] mt-1 leading-normal">
                  <label htmlFor="date_start">{t("Dates Attended (Optional)")}</label>
                  <select
                    id="date_start"
                    name="date_start"
                    className="block w-full input focus:outline-none focus:border-[#2525258a] focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    value={dateWorkFrom}
                    onChange={(e) => setDateWorkFrom(e.target.value)}
                  >
                    <option value="">{t("from")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>
                {/* Date End Input */}
                <div className="w-[44%] mt-1 leading-normal">
                  <label
                    htmlFor="date_end"
                    className="text-[#344054] bg-[#ffffff] text-xs font-normal mb-1 inline-block"
                  ></label>
                  <select
                    id="date_end"
                    name="date_end"
                    className="block w-full input focus:outline-none focus:border-[#2525258a] focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    value={dateWorkTo}
                    onChange={(e) => setDateWorkTo(e.target.value)}
                  >
                    <option value="">{t("to")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {/* Job Role Input */}
              <div className="mb-7">
                <label>{t("Job Role (optional)")}</label>
                <input
                  type="text"
                  value={jobRole}
                  onChange={(e) => setJobRole(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Sales manager")}
                />
              </div>
              {/* Description Input */}
              <div className="mb-7">
                <label>{t("Description (optional)")}</label>
                <textarea
                  value={descWork}
                  onChange={(e) => setDescWork(e.target.value)}
                  className="block p-4 h-24 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  rows={6}
                  placeholder={t("Ex: Explain here what was your responsibility")}
                />
              </div>
            </div>
            {/* Add Work Button */}
            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setCompanyName("");
                  setDateWorkFrom("");
                  setDateWorkTo("");
                  setJobRole("");
                  setDescWork("");
                  setShowAddWorkModal(false);
                }}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleAddWork}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Add")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Work Modal */}
      {showEditWorkModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Edit Work")}</h3>
              <button
                onClick={() => setShowEditWorkModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-y-auto max-h-[400px]">
              <div className="mb-7">
                <label>{t("Company name")}</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Google")}
                />
              </div>
              <div className="flex justify-between flex-wrap w-full text-start mb-7">
                {/* Date Start Input */}
                <div className="w-[44%] mt-1 leading-normal">
                  <label htmlFor="date_start">{t("Dates Attended (Optional)")}</label>
                  <select
                    id="date_start"
                    name="date_start"
                    className="block w-full input focus:outline-none focus:border-[#2525258a] focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    value={dateWorkFrom}
                    onChange={(e) => setDateWorkFrom(e.target.value)}
                  >
                    <option value="">{t("from")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>
                {/* Date End Input */}
                <div className="w-[44%] mt-1 leading-normal">
                  <label
                    htmlFor="date_end"
                    className="text-[#344054] bg-[#ffffff] text-xs font-normal mb-1 inline-block"
                  ></label>
                  <select
                    id="date_end"
                    name="date_end"
                    className="block w-full input focus:outline-none focus:border-[#2525258a] focus-within:outline-none placeholder:text-sm placeholder:text-[#BEB5C3] bg-[#ffffff]"
                    value={dateWorkTo}
                    onChange={(e) => setDateWorkTo(e.target.value)}
                  >
                    <option value="">{t("to")}</option>
                    {years.map((year, index) => (
                      <option key={index} value={year}>
                        {year}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {/* Job Role Input */}
              <div className="mb-7">
                <label>{t("Job Role (optional)")}</label>
                <input
                  type="text"
                  value={jobRole}
                  onChange={(e) => setJobRole(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Sales manager")}
                />
              </div>
              {/* Description Input */}
              <div className="mb-7">
                <label>{t("Description (optional)")}</label>
                <textarea
                  value={descWork}
                  onChange={(e) => setDescWork(e.target.value)}
                  className="block p-4 h-24 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  rows={6}
                  placeholder={t("Ex: Explain here what was your responsibility")}
                />
              </div>
            </div>
            {/* Edit Work Button */}
            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setCompanyName("");
                  setDateWorkFrom("");
                  setDateWorkTo("");
                  setJobRole("");
                  setDescWork("");
                  setShowEditWorkModal(false);
                }}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleEditWork}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Project Modal Done */}
      {showAddProjectModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Add Portfolio Project")}</h3>
              <button
                onClick={() => {
                  setProjectTitle("");
                  setProjectRole("");
                  setProjectDescription("");
                  setImages([]);
                  setCoverImage(null);
                  setUploading(false);
                  setShowAddProjectModal(false);
                }}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-y-auto max-h-[400px]">
              <div className="mb-7">
                <label>{t("Project Title")}</label>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                  focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Amazing Project")}
                />
              </div>
              <div className="mb-7">
                <label>{t("Your Role")}</label>
                <input
                  type="text"
                  value={projectRole}
                  onChange={(e) => setProjectRole(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                  focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Developer, Designer")}
                />
              </div>
              <div className="mb-7">
                <label>{t("Description")}</label>
                <textarea
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  className="block p-4 h-24 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: This project is about...")}
                />
              </div>
              <div className="flex mb-7 items-center justify-center border-[#D9D9D9] border-2 p-4 cursor-pointer w-64 h-48 bg-[#F1F1F1] rounded-lg text-sm">
                <label className="w-full h-full text-center cursor-pointer flex flex-col items-center justify-center">
                  <CiImageOn size={38} className="mb-2" />
                  <span>
                    {t("Drag image here or")}{" "}
                    <span className="text-[#0E9F6E] cursor-pointer font-medium">
                      {t("browse")}
                    </span>
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg, image/png"
                    multiple
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="mb-4">
                {images.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                    {images.map((image, index) => (
                      <div key={index} className="relative">
                        <img
                          src={URL.createObjectURL(image)}
                          alt={`Project Image ${index + 1}`}
                          className="w-full h-full object-cover rounded-lg"
                        />
                        <button
                          onClick={() => handleRemoveImage(index)}
                          className="absolute top-2 end-2 bg-red-500 text-white rounded-full px-2"
                        >
                          &times;
                        </button>
                        <button
                          onClick={() => handleSetCoverImage(index)}
                          className={`absolute bottom-2 end-2 ${
                            coverImage === index
                              ? "bg-green-500"
                              : "bg-gray-500"
                          } text-white rounded-full p-1`}
                        >
                          {coverImage === index ? t("Cover") : t("Set as Cover")}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {uploading && (
                <div className="flex justify-center mt-4">
                  <CircularProgress />
                </div>
              )}
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setProjectTitle("");
                  setProjectRole("");
                  setProjectDescription("");
                  setImages([]);
                  setCoverImage(null);
                  setUploading(false);
                  setShowAddProjectModal(false);
                }}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleAddProject}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
                disabled={uploading}
              >
                {uploading ? t("Uploading...") : t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Project Modal Done */}
      {showEditProjectModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <div className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Edit Portfolio Project")}</h3>
              <button
                onClick={() => {
                  setProjectTitle("");
                  setProjectRole("");
                  setProjectDescription("");
                  setImages([]);
                  setCoverImage(null);
                  setUploading(false);
                  setShowEditProjectModal(false);
                }}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-y-auto max-h-[400px]">
              <div className="mb-7">
                <label>{t("Project Title")}</label>
                <input
                  type="text"
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                  focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Amazing Project")}
                />
              </div>
              <div className="mb-7">
                <label>{t("Your Role")}</label>
                <input
                  type="text"
                  value={projectRole}
                  onChange={(e) => setProjectRole(e.target.value)}
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                  focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: Developer, Designer")}
                />
              </div>
              <div className="mb-7">
                <label>{t("Description")}</label>
                <textarea
                  value={projectDescription}
                  onChange={(e) => setProjectDescription(e.target.value)}
                  className="block p-4 h-24 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                  focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3]"
                  placeholder={t("Ex: This project is about...")}
                />
              </div>
              <div className="flex mb-7 items-center justify-center border-[#D9D9D9] border-2 p-4 cursor-pointer w-64 h-48 bg-[#F1F1F1] rounded-lg text-sm">
                <label className="w-full h-full text-center cursor-pointer flex flex-col items-center justify-center">
                  <CiImageOn size={38} className="mb-2" />
                  <span>
                    {t("Drag image here or")}{" "}
                    <span className="text-[#0E9F6E] cursor-pointer font-medium">
                      {t("browse")}
                    </span>
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg, image/png"
                    multiple
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="mb-4">
                {images.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                    {images.map((image, index) => (
                      <div key={index} className="relative">
                        <img
                          src={image.url || URL.createObjectURL(image)}
                          alt={`Project Image ${index + 1}`}
                          className="w-full h-full object-cover rounded-lg"
                        />
                        <button
                          onClick={() => handleRemoveImage(index)}
                          className="absolute top-2 end-2 bg-red-500 text-white rounded-full px-2"
                        >
                          &times;
                        </button>
                        <button
                          onClick={() => handleSetCoverImage(index)}
                          className={`absolute bottom-2 end-2 ${
                            coverImage === index
                              ? "bg-green-500"
                              : "bg-gray-500"
                          } text-white rounded-full p-1`}
                        >
                          {coverImage === index ? t("Cover") : t("Set as Cover")}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {uploading && (
                <div className="flex justify-center mt-4">
                  <CircularProgress />
                </div>
              )}
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setProjectTitle("");
                  setProjectRole("");
                  setProjectDescription("");
                  setImages([]);
                  setCoverImage(null);
                  setUploading(false);
                  setShowEditProjectModal(false);
                }}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleEditProject}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
                disabled={uploading}
              >
                {uploading ? t("Uploading...") : t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Occupation Title Modal Done */}
      {showEditOccupationTitleModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <form
            onSubmit={handleEditOccupationTitle}
            className="bg-white rounded-xl shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Edit Occupation Title")}</h3>
              <button
                onClick={() => setShowEditOccupationTitleModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-x-auto min-h-fit">
              <div className="mb-7">
                <label className="text-[#333] font-medium text-xl mb-3">
                  {t("Write a title for your occupation")}
                </label>
                <input
                  type="text"
                  className="block p-4 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                  focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3] text-gray-600"
                  name="userOccupation"
                  defaultValue={currentUser.userOccupation}
                />
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => setShowEditOccupationTitleModal(false)}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                type="submit"
                className="px-5 py-2 !bg-[#0E9F6E] !text-white rounded-3xl hover:!bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Budget Modal */}
      {showEditBudgetModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 relative w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-2xl font-semibold">{t("Edit Hourly Rate")}</h2>
              <button
                onClick={() => setShowEditBudgetModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="my-4 w-full">
              <div className="w-full mb-3 flex justify-between items-center">
                <div className="flex flex-col flex-start">
                  <span className="me-2">{t("From")}</span>
                  <div className="flex">
                    <input
                      type="number"
                      className="border border-gray-300 p-2 rounded-md focus:outline-none focus:border-green-500 w-1/2"
                      value={tempHourlyRateFrom}
                      onChange={(e) => setTempHourlyRateFrom(e.target.value)}
                    />
                    <div className="ms-2 flex items-center">{t("$ /hr")}</div>
                  </div>
                </div>
                <div className="flex flex-col flex-start">
                  <span className="me-2">{t("To")}</span>
                  <div className="flex">
                    <input
                      type="number"
                      className="border border-gray-300 p-2 rounded-md focus:outline-none focus:border-green-500 w-1/2"
                      value={tempHourlyRateTo}
                      onChange={(e) => setTempHourlyRateTo(e.target.value)}
                    />
                    <span className="ms-2 flex items-center">{t("$ /hr")}</span>
                  </div>
                </div>
              </div>
              <div className="w-full text-[10px] text-gray-500">
                {t("This is the average rate for similar projects.")}
              </div>
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={() => setShowEditBudgetModal(false)}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleSaveBudget}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Description Modal */}
      {showEditProfileDescriptionModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <form
            onSubmit={handleEditProfileDescription}
            className="bg-white rounded-xl shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">
                {t("Edit Profile Description")}
              </h3>
              <button
                onClick={() => setShowEditProfileDescriptionModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-x-auto min-h-fit">
              <div className="mb-7">
                <textarea
                  className="block p-2 input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                     focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3] text-gray-600 w-full h-24 hover:border-[#DEBE1A]
                    focus:border-[#DEBE1A] border-[1px] border-[#E6E6E6]"
                  name="desc"
                  defaultValue={currentUser.desc}
                />
              </div>
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={() => setShowEditProfileDescriptionModal(false)}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                type="submit"
                className="px-5 py-2 !bg-[#0E9F6E] !text-white rounded-3xl hover:!bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Availability Modal */}
      {showEditAvailabilityModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <div className="bg-white rounded-lg p-6 relative w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-2xl font-semibold">{t("Availability")}</h2>
              <button
                onClick={() => setShowEditAvailabilityModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <h3 className="text-xl font-medium mb-1">{t("Hours per week")}</h3>
            <p className="mb-4 text-sm text-gray-500">
              {t("Knowing how much you can work helps FreelySlah find the right jobs for you.")}
            </p>
            <div>
              <p className="mt-4 mb-3 text-xl font-medium text-gray-800">
                {t("I can currently work:")}
              </p>
              <div className="flex flex-col">
                <label className="flex items-center mb-4">
                  <input
                    type="radio"
                    className={`${styles.customRadio} form-radio text-green-500 me-2 `}
                    name="availability"
                    value="More than 30 hrs/week"
                    checked={tempAvailability === "More than 30 hrs/week"}
                    onChange={() =>
                      setTempAvailability("More than 30 hrs/week")
                    }
                  />
                  {t("More than 30 hrs/week")}
                </label>
                <label className=" flex items-center mb-4">
                  <input
                    type="radio"
                    name="availability"
                    value="Less than 30 hrs/week"
                    checked={tempAvailability === "Less than 30 hrs/week"}
                    onChange={() =>
                      setTempAvailability("Less than 30 hrs/week")
                    }
                    className={`${styles.customRadio} form-radio text-green-500 me-2 `}
                  />
                  {t("Less than 30 hrs/week")}
                </label>
                <label className="flex items-center mb-4">
                  <input
                    type="radio"
                    className={`${styles.customRadio} form-radio text-green-500 me-2 `}
                    name="availability"
                    value="As needed - open to offers"
                    checked={tempAvailability === "As needed - open to offers"}
                    onChange={() =>
                      setTempAvailability("As needed - open to offers")
                    }
                  />
                  {t("As needed - open to offers")}
                </label>
                <label className="flex items-center">
                  <input
                    type="radio"
                    className={`${styles.customRadio} form-radio text-green-500 me-2 `}
                    name="availability"
                    value="None"
                    checked={tempAvailability === "None"}
                    onChange={() => setTempAvailability("None")}
                  />
                  {t("None")}
                </label>
              </div>
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={() => setShowEditAvailabilityModal(false)}
                className="px-4 py-2 me-2 text-[#0E9F6E]"
              >
                {t("Cancel")}
              </button>
              <button
                onClick={handleEditAvailability}
                className="px-5 py-2 bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
              >
                {t("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Profile Image Modal Done */}
      {showEditProfileModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center z-50">
          <form
            onSubmit={handleSaveProfileImage}
            className="bg-white rounded-lg shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]"
          >
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{t("Edit Profile Image")}</h3>
              <button
                onClick={() => setShowEditProfileModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="flex flex-col items-center">
              <input
                type="file"
                accept="image/jpeg, image/png"
                onChange={handleImageUploadProfile}
                className="hidden"
                id="profile-image-upload"
              />
              <label
                htmlFor="profile-image-upload"
                className="flex flex-col items-center justify-center border-2 border-dashed border-gray-300 w-64 h-64 cursor-pointer"
              >
                {newProfileImage ? (
                  <img
                    src={URL.createObjectURL(newProfileImage)}
                    alt={t("New profile")}
                    className="w-full h-full object-cover rounded-md"
                  />
                ) : (
                  <>
                    <MdOutlineEdit size={48} className="text-gray-400" />
                    <span className="text-gray-500">
                      {t("Click to upload new profile image")}
                    </span>
                  </>
                )}
              </label>
              {uploading && <div className="mt-4">{t("Uploading...")}</div>}
            </div>
            <div className="flex items-center justify-between mt-4">
              <div className="flex items-center">
                <label className="me-2">{t("Online Status:")}</label>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={isOnline}
                    onChange={() => setIsOnline(!isOnline)}
                    name="isOnline"
                    defaultValue={isOnline}
                  />
                  <span className="slider round"></span>
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  onClick={() => setShowEditProfileModal(false)}
                  className="px-4 py-2 me-2 text-[#0E9F6E]"
                >
                  {t("Cancel")}
                </button>
                <button
                  className="px-5 py-2 !bg-[#0E9F6E] !text-white rounded-3xl hover:!bg-[#046c4e]"
                  type="submit"
                  disabled={uploading}
                >
                  {t("Save")}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default EditMyProfile;
