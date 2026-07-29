/** @type {import('react-doctor').ReactDoctorConfig} */
const config = {
  ignore: {
    files: ['public/models/**', 'scripts/**', 'fixtures/**'],
    overrides: [
      {
        files: ['hooks/use-gallery-view.ts'],
        rules: ['react-hooks-js/set-state-in-effect'],
      },
      {
        files: ['components/photo-editor/local-edit-picker.tsx'],
        rules: ['react-doctor/no-create-object-url-without-revoke'],
      },
    ],
  },
  rules: {
    'react-doctor/no-giant-component': 'error',
    'react-doctor/no-many-boolean-props': 'off',
  },
};

export default config;
