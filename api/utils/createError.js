const createError = (status, message, details) => {
  const err = new Error(message);
  err.status = status;
  if (details) err.details = details;
  return err;
};

export default createError;
