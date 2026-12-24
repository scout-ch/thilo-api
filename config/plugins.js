const CLOUDINARY_FOLDER = 'thilo';

// Quizzes are JSON files that chapters link to
const ALLOWED_UPLOADS = [
  'image/*',
  'video/*',
  'audio/*',
  'application/json',
  'application/pdf',
  'application/postscript',
];

const cloudinary = (env) => ({
  provider: 'cloudinary',
  providerOptions: {
    cloud_name: env('CLOUDINARY_NAME'),
    api_key: env('CLOUDINARY_KEY'),
    api_secret: env('CLOUDINARY_SECRET'),
  },
  actionOptions: {
    upload: { folder: CLOUDINARY_FOLDER },
    uploadStream: { folder: CLOUDINARY_FOLDER },
  },
});

module.exports = ({ env }) => {
  // Containers have no persistent disk, so production must never fall back to
  // local uploads. Without credentials, development stores files in public/uploads.
  const useCloudinary = env('NODE_ENV') === 'production' || Boolean(env('CLOUDINARY_NAME'));

  return {
    'users-permissions': {
      config: { jwtSecret: env('JWT_SECRET') },
    },
    upload: {
      config: {
        ...(useCloudinary && cloudinary(env)),
        security: { allowedTypes: ALLOWED_UPLOADS },
      },
    },
  };
};
