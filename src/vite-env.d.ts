declare module "*.geojson" {
  const data: {
    type: "FeatureCollection";
    features: unknown[];
  };

  export default data;
}