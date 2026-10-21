/** @type {import('react-doctor').ReactDoctorConfig} */
const config = {
  ignore: {
    overrides: [
      {
        files: ['src/features/gallery/hooks/use-gallery-view.ts'],
        rules: ['react-hooks-js/set-state-in-effect'],
      },
    ],
  },
  rules: {
    'react-doctor/no-giant-component': 'error',
    'react-doctor/no-many-boolean-props': 'off',
  },
};

export default config;
