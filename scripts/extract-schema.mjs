// Extract of the Digitransit GraphQL schema: the types and fields the queries
// of src/digitransit-api.js use, written to test/fixtures/digitransit-schema.graphql.
//
// Usage (after a change to a query):
//   curl -sO https://raw.githubusercontent.com/HSLdevcom/OpenTripPlanner/v2/application/src/main/resources/org/opentripplanner/apis/gtfs/schema.graphqls
//   node scripts/extract-schema.mjs schema.graphqls src/digitransit-api.js test/fixtures/digitransit-schema.graphql
//   npx prettier --write test/fixtures/digitransit-schema.graphql
import { readFileSync, writeFileSync } from 'node:fs';
import {
  buildSchema,
  parse,
  TypeInfo,
  visit,
  visitWithTypeInfo,
  getNamedType,
  isUnionType,
  isEnumType,
  isInputObjectType,
  isScalarType,
  GraphQLSchema,
  GraphQLObjectType,
  GraphQLUnionType,
  GraphQLInputObjectType,
  printSchema,
} from 'graphql';
const [schemaPath, apiPath, outPath] = process.argv.slice(2);
const full = buildSchema(readFileSync(schemaPath, 'utf8'));
const api = await import(new URL(apiPath, `file://${process.cwd()}/`).href);
const docs = [
  ...Object.values(api.QUERIES),
  api.departuresQuery([
    { id: 'a', station: false },
    { id: 'b', station: true },
  ]),
];
const used = new Map(); // type -> Set(field)
const add = (type, field) => {
  if (!used.has(type)) used.set(type, new Set());
  if (field) used.get(type).add(field);
};
for (const doc of docs) {
  const info = new TypeInfo(full);
  visit(
    parse(doc),
    visitWithTypeInfo(info, {
      Field() {
        const parent = info.getParentType();
        const def = info.getFieldDef();
        if (!parent || !def || def.name.startsWith('__')) return;
        add(parent.name, def.name);
        const named = getNamedType(def.type);
        add(named.name);
        for (const arg of def.args) add(getNamedType(arg.type).name);
      },
      InlineFragment(node) {
        if (node.typeCondition) add(node.typeCondition.name.value);
      },
      FragmentDefinition(node) {
        add(node.typeCondition.name.value);
      },
    }),
  );
}
// Close over unions, inputs and argument types.
let grew = true;
while (grew) {
  grew = false;
  for (const name of [...used.keys()]) {
    const type = full.getType(name);
    const more = [];
    if (isUnionType(type)) more.push(...type.getTypes().map((t) => t.name));
    if (isInputObjectType(type)) {
      for (const f of Object.values(type.getFields())) more.push(getNamedType(f.type).name);
    }
    for (const m of more)
      if (!used.has(m)) {
        add(m);
        grew = true;
      }
  }
}
const built = new Map();
const get = (name) => {
  if (built.has(name)) return built.get(name);
  const type = full.getType(name);
  let out;
  if (isScalarType(type) || isEnumType(type)) out = type;
  else if (isUnionType(type))
    out = new GraphQLUnionType({
      name,
      description: type.description,
      types: () => type.getTypes().map((t) => get(t.name)),
    });
  else if (isInputObjectType(type))
    out = new GraphQLInputObjectType({
      name,
      description: type.description,
      fields: () =>
        Object.fromEntries(
          Object.entries(type.getFields()).map(([k, f]) => [
            k,
            { type: wrap(f.type), description: f.description, defaultValue: f.defaultValue },
          ]),
        ),
    });
  else {
    const keep = used.get(name) ?? new Set();
    const fields = Object.values(type.getFields());
    const chosen = fields.filter((f) => keep.has(f.name));
    const list = chosen.length ? chosen : [fields.find((f) => isScalarType(getNamedType(f.type)))];
    out = new GraphQLObjectType({
      name,
      description: type.description,
      fields: () =>
        Object.fromEntries(
          list.map((f) => [
            f.name,
            {
              type: wrap(f.type),
              description: f.description,
              deprecationReason: f.deprecationReason,
              args: Object.fromEntries(
                f.args.map((a) => [
                  a.name,
                  { type: wrap(a.type), description: a.description, defaultValue: a.defaultValue },
                ]),
              ),
            },
          ]),
        ),
    });
    for (const f of list) {
      const n = getNamedType(f.type).name;
      if (!used.has(n)) add(n);
      for (const a of f.args) {
        const an = getNamedType(a.type).name;
        if (!used.has(an)) add(an);
      }
    }
  }
  built.set(name, out);
  return out;
};
function wrap(type) {
  if (type.ofType) return new type.constructor(wrap(type.ofType));
  return get(type.name);
}
const query = get(full.getQueryType().name);
const schema = new GraphQLSchema({ query });
const header = `# Extract of the GraphQL schema of OpenTripPlanner as deployed by Digitransit
# (https://github.com/HSLdevcom/OpenTripPlanner, branch v2, file
# application/src/main/resources/org/opentripplanner/apis/gtfs/schema.graphqls,
# read on ${new Date().toISOString().slice(0, 10)}): only the types and fields the queries of the integration
# use, to check them offline (test/digitransit-api.test.js). Regenerate it when
# a query changes; never edit it by hand.
`;
writeFileSync(outPath, header + printSchema(schema) + '\n');
console.log([...used.keys()].length, 'types');
