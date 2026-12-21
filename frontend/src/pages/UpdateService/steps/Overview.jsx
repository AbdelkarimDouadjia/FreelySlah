import React, { useState, useContext, useEffect } from "react";
import { MdOutlineEdit } from "react-icons/md";
import { toast } from "react-toastify";
import ServiceContext from "../ServiceContext";
import { CATEGORIES } from "../../../constants/catalog";
import { t as tr } from "../../../i18n";

const categories = CATEGORIES;

const Overview = () => {
  const myContext = useContext(ServiceContext);
  const updateContext = myContext.serviceDetails;

  // Initialize state from context
  const [title, setTitle] = useState("");
  const [serviceCategory, setServiceCategory] = useState("Programming & Tech");
  const [serviceSubCategory, setServiceSubCategory] = useState("Web Development");
  const [tags, setTags] = useState([]);

  // Effect to initialize state from context on mount
  useEffect(() => {
    setTitle(updateContext.serviceTitle.replace("You will get ", "") || "");
    setServiceCategory(updateContext.serviceCategory || "Web Design");
    setServiceSubCategory(updateContext.serviceSubCategory || "UI/UX Design");
    setTags(updateContext.serviceSearchTags || []);
  }, [updateContext]);

  const [charCount, setCharCount] = useState(title.length);
  const [wordCount, setWordCount] = useState(
    title
      .trim()
      .split(/\s+/)
      .filter((word) => word.length > 0).length
  );

  const handleTitleChange = (e) => {
    const value = e.target.value;
    setTitle(value);
    setCharCount(value.length);

    const words = value.trim().split(/\s+/);
    setWordCount(words.filter((word) => word.length > 0).length);

    updateContext.setServiceTitle("You will get " + value);
  };

  // Prefill with the service being edited once it has loaded
  const loadedId = updateContext.gigId;
  useEffect(() => {
    if (!loadedId) return;
    const t = (updateContext.serviceTitle || "").replace(/^You will get\s*/i, "");
    setTitle(t);
    setCharCount(t.length);
    setWordCount(t.trim().split(/\s+/).filter(Boolean).length);
    if (updateContext.serviceCategory) setServiceCategory(updateContext.serviceCategory);
    if (updateContext.serviceSubCategory) setServiceSubCategory(updateContext.serviceSubCategory);
    setTags(updateContext.serviceSearchTags || []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedId]);

  const [showEditServiceCategoryModal, setShowEditServiceCategoryModal] =
    useState(false);
  const [tempServiceCategory, setTempServiceCategory] =
    useState(serviceCategory);
  const [tempServiceSubCategory, setTempServiceSubCategory] =
    useState(serviceSubCategory);

  const openEditServiceCategoryModal = (event) => {
    event.preventDefault();
    setTempServiceCategory(serviceCategory);
    setTempServiceSubCategory(serviceSubCategory);
    setShowEditServiceCategoryModal(true);
  };

  const handleEditServiceCategory = () => {
    setServiceCategory(tempServiceCategory);
    setServiceSubCategory(tempServiceSubCategory);
    updateContext.setServiceCategory(tempServiceCategory);
    updateContext.setServiceSubCategory(tempServiceSubCategory);
    toast.success(tr("Service category updated successfully"));
    setShowEditServiceCategoryModal(false);
  };

  const [showEditTagsModal, setShowEditTagsModal] = useState(false);
  const [newTag, setNewTag] = useState("");

  const handleAddTag = (event) => {
    event.preventDefault();
    if (newTag.trim()) {
      const updatedTags = [...tags, newTag.trim()];
      setTags(updatedTags);
      updateContext.setServiceSearchTags(updatedTags);
      setNewTag("");
      toast.success(tr("Tag added successfully"));
    }
    setShowEditTagsModal(false);
  };

  const handleDeleteTag = (tagToDelete) => {
    const updatedTags = tags.filter((tag) => tag !== tagToDelete);
    setTags(updatedTags);
    updateContext.setServiceSearchTags(updatedTags);
    toast.success(tr("Tag deleted successfully"));
  };

  const openEditTagsModal = (event) => {
    event.preventDefault();
    setShowEditTagsModal(true);
  };

  const next = () => {
    if (!updateContext.serviceTitle || wordCount < 7) {
      toast.error(tr("Please enter a valid title with at least 7 words"));
    } else if (!updateContext.serviceCategory) {
      toast.error(tr("Please select a category"));
    } else if (!updateContext.serviceSubCategory) {
      toast.error(tr("Please select a sub-category"));
    } else if (updateContext.serviceSearchTags.length < 3) {
      toast.error(tr("Please add at least 3 search tags"));
    } else {
      updateContext.setStep(updateContext.currentPage + 1);
    }
  };

  return (
    <div>
      <h2 className="text-5xl font-medium mb-11">{tr("Service overview")}</h2>

      <div className="mb-5">
        <label className="block font-medium mb-1 text-2xl">{tr("Title")}</label>
        <span className="text-xs text-[#181818]">
          {tr("Tell the client what you will deliver and how it benefits them.")}
        </span>
        <div className="relative w-full mt-2">
          <div className="flex items-center border border-[#E9E9E9] rounded-lg px-3 py-2 focus-within:border-[#3e3e3e5f] text-sm">
            <span className="text-gray-700 font-medium text-sm">
              {tr("You will get")}
            </span>
            <input
              type="text"
              placeholder={tr(" a fantastic deliverable that drives impact")}
              maxLength="75"
              className="flex-1 border-none focus:border-none focus:outline-none p-0 ms-2 text-gray-800 placeholder-gray-500"
              value={title}
              onChange={handleTitleChange}
            />
          </div>
          <div className="absolute -bottom-6 end-2 text-gray-500 text-xs">
            {charCount}{tr("/75 characters (min. 7 words:")} {wordCount})
          </div>
        </div>
      </div>

      {/* Service category section */}
      <div className="mb-6">
        <label className="block text-gray-700 text-lg font-medium">
          {tr("Category")}
        </label>
        <div className="flex items-center">
          <p className="w-full border border-gray-300 p-2 rounded-md focus:outline-none focus:border-green-500 border-none outline-none">
            {serviceCategory} - {serviceSubCategory}
          </p>
          <div className="flex items-center">
            <button
              onClick={openEditServiceCategoryModal}
              className="text-[#209211] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9]  me-2"
            >
              <MdOutlineEdit />
            </button>
          </div>
        </div>
      </div>

      {/* Search tags section */}
      <div className="mb-6">
        <label className="block text-gray-700 text-lg font-medium">
          {tr("Search Tags")}
        </label>
        <div className="flex flex-wrap gap-2">
          {tags.map((tag) => (
            <span
              key={tag}
              className="flex items-center py-0 px-[12px] bg-white text-sm text-[#676767] rounded-full border border-[#676767]"
            >
              {tag}
              <button
                onClick={() => handleDeleteTag(tag)}
                className="ms-2 text-[#676767] text-xl"
              >
                &times;
              </button>
            </span>
          ))}
          <button
            onClick={openEditTagsModal}
            className="text-[#209211] flex items-center justify-center border rounded-[50%] border-[#E6E6E6] text-lg p-[5px] hover:bg-[#F9F9F9]"
          >
            <MdOutlineEdit />
          </button>
        </div>
      </div>
      <p className="text-xs text-gray-500 mb-4">
        {tr("Please note: Some categories require that sellers verify their skills.")}
      </p>
      {/* Edit Category Modal */}
      {showEditServiceCategoryModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{tr("Edit Service Category")}</h3>
              <button
                onClick={() => setShowEditServiceCategoryModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-x-auto min-h-fit">
              <div className="mb-7">
                <label className="text-[#333] font-medium text-xl mb-3">
                  {tr("Category")}
                </label>
                <select
                  className="block p-2 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                   focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3] text-gray-600"
                  value={tempServiceCategory}
                  onChange={(e) => {
                    setTempServiceCategory(e.target.value);
                    setTempServiceSubCategory(
                      (categories[e.target.value] || [])[0] || ""
                    );
                  }}
                >
                  {Object.keys(categories).map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
              </div>
              <div className="mb-7">
                <label className="text-[#333] font-medium text-xl mb-3">
                  {tr("Specialty")}
                </label>
                <select
                  className="block p-2 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                   focus-within:outline-none focus-within:border  placeholder:text-sm placeholder:text-[#BEB5C3] text-gray-600"
                  value={tempServiceSubCategory}
                  onChange={(e) => setTempServiceSubCategory(e.target.value)}
                >
                  {(categories[tempServiceCategory] || []).map((subCategory) => (
                    <option key={subCategory} value={subCategory}>
                      {subCategory}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <button
                onClick={() => setShowEditServiceCategoryModal(false)}
                className="px-4 py-2 me-2 text-fs-brand"
              >
                {tr("Cancel")}
              </button>
              <button
                onClick={handleEditServiceCategory}
                className="px-5 py-2 bg-fs-brand text-white rounded-3xl hover:bg-fs-brand-deep"
              >
                {tr("Save")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Tags Modal */}
      {showEditTagsModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full flex items-center justify-center">
          <div className="bg-white rounded-xl shadow-lg p-6 w-11/12 md:w-2/3 lg:w-1/2 max-w-[740px]">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-3xl font-semibold">{tr("Add Tag")}</h3>
              <button
                onClick={() => setShowEditTagsModal(false)}
                className="text-gray-600 hover:text-gray-900 !text-5xl"
              >
                &times;
              </button>
            </div>
            <div className="px-3 overflow-x-auto min-h-fit">
              <div className="mb-7">
                <input
                  type="text"
                  className="block p-2 w-full input bg-[#ffffff] focus:outline-none focus:border-[#2525258a] 
                   focus-within:outline-none focus-within:border placeholder:text-sm placeholder:text-[#BEB5C3] text-gray-600"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end mt-4">
              <button
                onClick={handleAddTag}
                className="px-5 py-2 bg-fs-brand text-white rounded-3xl hover:bg-fs-brand-deep"
              >
                {tr("Add")}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="w-full flex flex-wrap justify-between mt-11">
        <button
          className="px-5 py-2 !bg-fs-brand text-white rounded-3xl hover:bg-fs-brand-deep"
          type="button"
          onClick={next}
        >
          {updateContext.currentPage < 6 ? tr("Next") : tr("Submit")}
        </button>
      </div>

    </div>
  );
};

export default Overview;
