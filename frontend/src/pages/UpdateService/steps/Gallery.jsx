import React, { useState, useEffect, useContext } from "react";
import { toast } from "react-toastify";
import { GoTrash } from "react-icons/go";
import ServiceContext from "../ServiceContext";
import { CiImageOn } from "react-icons/ci";
import styles from "../CreateService.module.css";
import upload from "../../../utils/upload";
import CircularProgress from "./CircularProgress"; // Import the custom CircularProgress component
import { t } from "../../../i18n";

const Gallery = () => {
  const myContext = useContext(ServiceContext);
  const updateContext = myContext.serviceDetails;
  const [images, setImages] = useState([]);
  const [coverImage, setCoverImage] = useState(null);
  const [uploading, setUploading] = useState(false);

  // Load initial values from context
  useEffect(() => {
    if (updateContext.serviceImages) {
      setImages(updateContext.serviceImages.map((url) => ({ url })));
    }
    if (updateContext.coverImage !== null) {
      setCoverImage(updateContext.coverImage);
    }
  }, [updateContext.serviceImages, updateContext.coverImage]);

  const handleImageUpload = async (e) => {
    const files = Array.from(e.target.files);
    const validFiles = files.filter(
      (file) =>
        file.size <= 10 * 1024 * 1024 &&
        (file.type === "image/jpeg" || file.type === "image/png")
    );

    if (validFiles.length + images.length > 20) {
      toast.error(t("You can upload up to 20 images."));
    } else {
      const newImages = [...images, ...validFiles.map((file) => ({ file }))];
      setImages(newImages);

      // Start uploading process
      setUploading(true);

      try {
        // Upload each image and update the state with the URL
        const uploadedImageURLs = await Promise.all(
          validFiles.map(async (file) => {
            const url = await upload1(file);
            return url;
          })
        );

        // Do something with the uploaded image URLs, like save them to a database
        const updatedImages = [
          ...images.map((img) => img.url),
          ...uploadedImageURLs,
        ];
        setImages(updatedImages.map((url) => ({ url })));
        updateContext.setServiceImages(updatedImages);

        // Notify user that all images are uploaded
        toast.success(t("All images have been successfully uploaded."));
      } catch (error) {
        console.error("Error uploading images:", error);
        toast.error(t("Error uploading images. Please try again."));
      } finally {
        setUploading(false);
      }
    }
  };

  const handleRemoveImage = (index) => {
    const newImages = [...images];
    newImages.splice(index, 1);
    setImages(newImages.map((img) => ({ url: img.url })));
    updateContext.setServiceImages(newImages.map((img) => img.url));
    if (index === coverImage) {
      setCoverImage(null);
      updateContext.setCoverImage(null);
    }
  };

  const handleSetCoverImage = (index) => {
    setCoverImage(index);
    updateContext.setCoverImage(index);
  };

  const next = () => {
    if (uploading) {
      toast.warning(t("Images are still uploading. Please wait."));
    } else if (images.length < 3) {
      toast.error(t("Please upload at least 3 images."));
    } else if (coverImage === null) {
      toast.error(t("Please select a cover image."));
    } else {
      updateContext.setStep(updateContext.currentPage + 1);
    }
  };

  // Function to upload a single file and return its URL
  const upload1 = async (file) => {
    const url = await upload(file, "gigs");
    return url;
  };

  return (
    <div>
      <h2 className="text-5xl font-medium mb-4">{t("Create a project gallery")}</h2>

      <div className="mb-8 text-[#3e3e3e] ">
        <p>
          {t("Upload up to 20 images (.jpg or .png), up to 10MB each and less than 4,000 pixels in width or height.")}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {images.map((image, index) => (
          <div key={index} className="relative border p-2 mb-9 rounded-2xl">
            <img
              src={image.url ? image.url : URL.createObjectURL(image.file)}
              alt={`Upload Preview ${index + 1}`}
              className="w-full h-full object-contain"
            />
            <button
              className="absolute top-1 end-1 bg-white rounded-full hover:bg-gray-200 text-[#0E9F6E] hover:text-red-500 border border-gray-300 hover:border-red-500 p-2"
              onClick={() => handleRemoveImage(index)}
            >
              <GoTrash className="w-4 h-4 hover:text-red-500" />
            </button>
            <div className="flex justify-start mt-5 ">
              <input
                type="radio"
                name="coverImage"
                checked={coverImage === index}
                onChange={() => handleSetCoverImage(index)}
                className={styles.customRadio}
              />
              <label className="ms-2">{t("Set as project cover")}</label>
            </div>
          </div>
        ))}
        <div className="flex items-center justify-center border-[#D9D9D9] border-2 p-4 cursor-pointer w-64 h-48 bg-[#F1F1F1] rounded-lg text-sm">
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
      </div>

      {uploading && (
        <div className="flex justify-center mt-4">
          <CircularProgress />
        </div>
      )}

      <div className="w-full flex flex-wrap justify-between mt-11">
        <button
          className="px-4 py-2 me-2 text-[#0E9F6E] border border-[#0E9F6E] rounded-3xl"
          type="button"
          onClick={() => updateContext.setStep(updateContext.currentPage - 1)}
        >
          {t("Previous")}
        </button>
        <button
          className="px-5 py-2 !bg-[#0E9F6E] text-white rounded-3xl hover:bg-[#046c4e]"
          type="button"
          onClick={next}
          //disabled={uploading} // Disable the button while uploading
        >
          {updateContext.currentPage < 6 ? t("Next") : t("Submit")}
        </button>
      </div>

    </div>
  );
};

export default Gallery;
