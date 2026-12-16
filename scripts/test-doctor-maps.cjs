// Run: node scripts/test-doctor-maps.cjs
// Uses the project's own compiler (Next's SWC); nothing is sent to Google,
// Photon or ERP: fetch and Google's loader are stand-ins.
//
// Covers the Doctor page's Google Maps work:
//   (a) a Google place -> the shape the Add form saves (doctorLocations.js
//       placeFromGoogle, suggestionResult), with a Chennai hospital and a
//       Madurai clinic;
//   (b) the Visiting Cards request a clinic Add / Edit sends (doctorSave.js
//       clinicRequestRow, typedRequestRow, sendDoctorRequest);
//   (c) the key comes from ERP, once; no key -> nothing from Google: Photon search, Leaflet map; with a
//       key, a failed Google search falls back to Photon.
// Also the GPS clinic's name and place, and the Google map's pixel maths.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const swc = require('next/dist/build/swc');

const root = path.resolve(__dirname, '..');

const FILES = [
  'components/googleMaps.js',
  'components/doctorLocations.js',
  'components/doctorPharmacies.js',
  'components/doctorSave.js',
  'components/doctorRow.js',
  'components/doctorMap.js',
  'components/doctorMapGoogle.js',
];

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log('  ok  ' + name);
  } catch (e) {
    console.error('  FAIL ' + name);
    throw e;
  }
}

// --------------------------------------------------------------- fixtures

// What Google's Place class gives for the Essentials fields (location is a
// LatLng: lat() / lng() are functions).
const latLng = (lat, lng) => ({ lat: () => lat, lng: () => lng });
const comp = (longText, ...types) => ({ longText, shortText: longText, types });

const CHENNAI_HOSPITAL = {
  id: 'ChIJ-test-apollo-greams',
  location: latLng(13.0633741, 80.2513612),
  formattedAddress: '21, Greams Lane, Off Greams Road, Thousand Lights West, Chennai, Tamil Nadu 600006, India',
  types: ['hospital', 'health', 'point_of_interest', 'establishment'],
  addressComponents: [
    comp('21', 'street_number'),
    comp('Greams Lane', 'route'),
    comp('Thousand Lights West', 'sublocality_level_1', 'sublocality', 'political'),
    comp('Chennai', 'locality', 'political'),
    comp('Chennai', 'administrative_area_level_3', 'political'),
    comp('Tamil Nadu', 'administrative_area_level_1', 'political'),
    comp('India', 'country', 'political'),
    comp('600006', 'postal_code'),
  ],
};

// No locality and no street number: the town comes from level 3.
const MADURAI_CLINIC = {
  id: 'ChIJ-test-madurai-clinic',
  location: latLng(9.9312004, 78.0918302),
  formattedAddress: 'Bypass Road, Ponmeni, Madurai, Tamil Nadu 625016, India',
  types: ['doctor', 'health', 'point_of_interest', 'establishment'],
  addressComponents: [
    comp('Bypass Road', 'route'),
    comp('Ponmeni', 'sublocality_level_1', 'sublocality', 'political'),
    comp('Madurai', 'administrative_area_level_3', 'political'),
    comp('Tamil Nadu', 'administrative_area_level_1', 'political'),
    comp('India', 'country', 'political'),
    comp('625016', 'postal_code'),
  ],
};

// One of Google's autocomplete suggestions (placePrediction).
const prediction = (name, rest, types, extra = {}) => ({
  placeId: extra.placeId || `ChIJ-${name.replace(/\W+/g, '-')}`,
  mainText: { text: name },
  secondaryText: { text: rest },
  text: { text: `${name}, ${rest}` },
  types,
  distanceMeters: extra.distanceMeters,
  toPlace: () => ({ fetchFields: async () => {}, ...extra.place }),
});

// ------------------------------------------------------------------ loader

async function main() {
  await swc.loadBindings();
  const compiled = new Map();
  for (const f of FILES) {
    const src = fs.readFileSync(path.join(root, f), 'utf8');
    const out = await swc.transform(src, {
      filename: f,
      jsc: { parser: { syntax: 'ecmascript', jsx: true } },
      module: { type: 'commonjs' },
    });
    compiled.set(path.normalize(f), out.code);
  }

  /**
   * A fresh copy of the modules, as a page with these env values would have.
   * `google`: what Google's loader gives per library (or throws).
   * `key`: the browser key ERP answers with (an Error: ERP does not answer).
   * `fetch`: the stand-in for the rest of the network.
   */
  function boot({ env = {}, key: erpKey = '', token = 'token a:b', google = null, fetch, clusterer = null, document = undefined, timers = null } = {}) {
    const cache = new Map();
    const calls = { importLibrary: [], setOptions: [], fetch: [], keyReads: [], warn: [] };
    const quietConsole = { ...console, warn: (...a) => calls.warn.push(a.join(' ')), info: () => {} };
    const loader = {
      setOptions: (o) => calls.setOptions.push(o),
      importLibrary: async (name) => {
        calls.importLibrary.push(name);
        if (!google) throw new Error('Tests: Google must not be loaded here');
        const lib = google[name];
        if (lib instanceof Error) throw lib;
        if (typeof lib === 'function') return lib();
        return lib;
      },
    };
    const doFetch = async (url, init) => {
      if (String(url).includes('survey_maps_key')) {
        calls.keyReads.push({ url: String(url), init });
        const k = typeof erpKey === 'function' ? erpKey() : erpKey;
        if (k instanceof Error) throw k;
        return { ok: true, status: 200, json: async () => ({ message: { key: k } }) };
      }
      calls.fetch.push({ url: String(url), init });
      return fetch ? fetch(String(url), init) : { ok: true, status: 200, json: async () => ({ features: [] }) };
    };
    function load(file) {
      const key = path.normalize(file);
      if (cache.has(key)) return cache.get(key).exports;
      const mod = { exports: {} };
      cache.set(key, mod);
      const dir = path.dirname(key);
      const ctx = {
        module: mod, exports: mod.exports, console: quietConsole,
        setTimeout: timers ? timers.set : setTimeout, clearTimeout: timers ? timers.clear : clearTimeout,
        document, MutationObserver: undefined, ResizeObserver: undefined,
        process: { env }, fetch: doFetch, Promise, Map, Set, WeakMap, Intl, Math, JSON, Number, String, Object, Symbol, TypeError, Error, URL,
        require: (name) => {
          if (name === '@googlemaps/js-api-loader') return loader;
          if (name === '@googlemaps/markerclusterer') {
            if (!clusterer) throw new Error('Tests: the clusterer is not loaded');
            return clusterer;
          }
          if (name === '../lib/erp/client') return { ERP_GRAPHQL_URL: 'https://erp.test/api/method/graphql', getToken: () => token };
          if (name === './DoctorDetail/lib/source') return { fetchAddresses: async () => [] };
          if (name === './features/support-report/data/erpClient') {
            return { makeConn: ({ url, token }) => ({ origin: String(url).replace(/\/+$/, ''), authToken: token }), gql: async () => ({}) };
          }
          if (name === './erpChecked') return { askChecked: async () => ({}) };
          if (name.startsWith('.')) {
            const target = path.normalize(path.join(dir, name));
            for (const c of [target, target + '.js', target + '.jsx']) if (compiled.has(c)) return load(c);
          }
          throw new Error('Tests: no stand-in for ' + name);
        },
      };
      vm.runInNewContext(compiled.get(key), ctx);
      return mod.exports;
    }
    return {
      calls,
      gm: load('components/googleMaps.js'),
      loc: load('components/doctorLocations.js'),
      save: load('components/doctorSave.js'),
      gmap: load('components/doctorMapGoogle.js'),
    };
  }

  const MAP_ENV = { NEXT_PUBLIC_GOOGLE_MAP_ID: 'test-map-id' };

  // ------------------------------------------------- (a) Google -> our shape
  console.log('(a) Google place -> our shape');
  {
    const { loc } = boot();

    await test('Chennai hospital: every field, Hospital, 6-decimal point, place id', () => {
      const p = loc.placeFromGoogle(CHENNAI_HOSPITAL, 'Apollo Hospitals');
      assert.deepEqual(JSON.parse(JSON.stringify(p)), {
        name: 'Apollo Hospitals',
        kind: 'Hospital',
        addr: '21, Greams Lane, Off Greams Road, Thousand Lights West, Chennai, Tamil Nadu 600006',
        street: '21 Greams Lane, Thousand Lights West',
        line1: '21 Greams Lane',
        line2: 'Thousand Lights West',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pin: '600006',
        ll: [13.063374, 80.251361],
        placeId: 'ChIJ-test-apollo-greams',
      });
    });

    await test('Madurai clinic: no locality -> town from administrative_area_level_3; Clinic', () => {
      const p = loc.placeFromGoogle(MADURAI_CLINIC, 'Sri Meenakshi Clinic');
      assert.equal(p.kind, 'Clinic');
      assert.equal(p.city, 'Madurai');
      assert.equal(p.state, 'Tamil Nadu');
      assert.equal(p.pin, '625016');
      assert.equal(p.line1, 'Bypass Road');
      assert.equal(p.line2, 'Ponmeni');
      assert.deepEqual([...p.ll], [9.9312, 78.09183]);
      assert.equal(p.placeId, 'ChIJ-test-madurai-clinic');
      assert.equal(p.addr, 'Bypass Road, Ponmeni, Madurai, Tamil Nadu 625016');
    });

    await test('no locality or level 3: the town is the sublocality', () => {
      const place = { ...MADURAI_CLINIC, addressComponents: MADURAI_CLINIC.addressComponents.filter((c) => !c.types.includes('administrative_area_level_3')) };
      assert.equal(loc.placeFromGoogle(place, 'X Clinic').city, 'Ponmeni');
    });

    await test('kind: a hospital type, or "hospital" in the name, is Hospital; else Clinic', () => {
      assert.equal(loc.kindOf(['general_hospital'], 'City Care'), 'Hospital');
      assert.equal(loc.kindOf(['doctor'], 'Meenakshi Mission Hospital'), 'Hospital');
      assert.equal(loc.kindOf(['doctor', 'medical_clinic'], 'Sri Clinic'), 'Clinic');
      assert.equal(loc.kindOf(undefined, ''), 'Clinic');
    });

    await test('a suggestion: name from mainText, address without India, distance, not yet a point', () => {
      const r = loc.suggestionResult(prediction('Apollo Hospitals', 'Greams Road, Chennai, Tamil Nadu, India', ['hospital'], { distanceMeters: 2400 }));
      assert.equal(r.name, 'Apollo Hospitals');
      assert.equal(r.addr, 'Greams Road, Chennai, Tamil Nadu');
      assert.equal(r.kind, 'Hospital');
      assert.equal(r.dist, '2.4 km');
      assert.equal(r.ll, null);
      assert.equal(r.google, true);
    });
  }

  console.log('Google names cut at the first " | "');
  {
    const { loc, save } = boot();
    const BAR = 'Apollo Hospitals Greams Lane | Hospital in Chennai';

    await test('placeName: cut at the first " | " only; " - " and a plain name stay', () => {
      assert.equal(loc.placeName(BAR), 'Apollo Hospitals Greams Lane');
      assert.equal(loc.placeName('A | B | C'), 'A');
      assert.equal(loc.placeName('Sri Ramachandra - Porur'), 'Sri Ramachandra - Porur');
      assert.equal(loc.placeName('  Kauvery Hospital  '), 'Kauvery Hospital');
      assert.equal(loc.placeName('A|B'), 'A|B', 'only " | " with spaces');
      assert.equal(loc.placeName(''), '');
    });

    await test('the search list shows the cut name', () => {
      const r = loc.suggestionResult(prediction(BAR, 'Greams Road, Chennai, Tamil Nadu, India', ['hospital']));
      assert.equal(r.name, 'Apollo Hospitals Greams Lane');
    });

    await test('the picked place and the request row (clinic_name) use the cut name', async () => {
      const pl = { AutocompleteSessionToken: class {}, AutocompleteSuggestion: { fetchAutocompleteSuggestions: async () => ({ suggestions: [] }) } };
      const b = boot({ env: MAP_ENV, key: 'test-key', google: { places: pl } });
      const r = b.loc.suggestionResult(prediction(BAR, 'Greams Road, Chennai, India', ['hospital']));
      r.pred.toPlace = () => ({ ...CHENNAI_HOSPITAL, fetchFields: async () => {} });
      const full = await b.loc.pickPlace(r, {});
      assert.equal(full.name, 'Apollo Hospitals Greams Lane');
      assert.equal(b.save.clinicRequestRow('LEAD-0001', full).clinic_name, 'Apollo Hospitals Greams Lane');
      // Even when the long name reaches placeFromGoogle straight.
      assert.equal(save.clinicRequestRow('LEAD-0001', loc.placeFromGoogle(CHENNAI_HOSPITAL, BAR)).clinic_name, 'Apollo Hospitals Greams Lane');
    });
  }

  // ------------------------------------- (b) the request's address row
  console.log('(b) Visiting Cards request: address row and send');
  {
    const { loc, save } = boot();
    const chennai = loc.placeFromGoogle(CHENNAI_HOSPITAL, 'Apollo Hospitals');

    await test('Google place: the full address row, google_place_id and plus code included', () => {
      assert.deepEqual(JSON.parse(JSON.stringify(save.clinicRequestRow('LEAD-0001', chennai))), {
        action: 'Add',
        clinic_type: 'Hospital',
        clinic_name: 'Apollo Hospitals',
        address_line1: '21 Greams Lane',
        address_line2: 'Thousand Lights West',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600006',
        latitude: 13.063374,
        longitude: 80.251361,
        plus_code: loc.plusCode(13.063374, 80.251361),
        google_place_id: 'ChIJ-test-apollo-greams',
      });
    });

    await test('Photon or GPS place (no place id): no google_place_id', () => {
      const row = save.clinicRequestRow('LEAD-0001', { ...chennai, placeId: '' });
      assert.equal('google_place_id' in row, false);
    });

    await test('an Edit row names the ERP Address it changes', () => {
      const row = save.clinicRequestRow('LEAD-0001', chennai, 'Edit', 'Apollo Hospitals-Hospital');
      assert.equal(row.action, 'Edit');
      assert.equal(row.erp_address, 'Apollo Hospitals-Hospital');
    });

    await test('same checks as before: no town, no name, not Clinic/Hospital', () => {
      assert.throws(() => save.clinicRequestRow('LEAD-0001', { ...chennai, city: '' }), /has no town or city/);
      assert.throws(() => save.clinicRequestRow('LEAD-0001', { ...chennai, name: '' }), /has no name/);
      assert.throws(() => save.clinicRequestRow('LEAD-0001', { ...chennai, kind: 'Doctor' }), /Pick Clinic or Hospital/);
    });

    await test('a typed address row keeps the text as written (long text runs into line 2)', () => {
      const long = 'x'.repeat(250);
      const row = save.typedRequestRow({ action: 'Edit', erpAddress: 'A-1', kind: 'Clinic', name: 'Sai Clinic', address: long });
      assert.equal(row.clinic_type, 'Clinic');
      assert.equal(row.erp_address, 'A-1');
      assert.equal(row.address_line1.length, 240);
      assert.equal(row.address_line2.length, 10);
      assert.equal(save.typedRequestRow({ kind: 'Doctor', address: 'a' }).clinic_type, undefined);
    });

    const creds = { erpUrl: 'https://erp.example.test/', authToken: 'token abc:def' };
    const answer = (status, json) => async () => ({ ok: status < 400, status, json: async () => json });

    await test('sendDoctorRequest posts one Visiting Cards record as the user, status Pending', async () => {
      const b = boot({ fetch: answer(200, { data: { name: 'VCD-2026-00001' } }) });
      const place = b.loc.placeFromGoogle(CHENNAI_HOSPITAL, 'Apollo Hospitals');
      const doc = { doctor_name: 'Dr Ravi', doctor: 'LEAD-0001', card_for: 'Existing doctor', source_type: 'Map / GPS', addresses: [b.save.clinicRequestRow('LEAD-0001', place)] };
      const r = await b.save.sendDoctorRequest(creds, doc);
      assert.equal(r.name, 'VCD-2026-00001');
      const call = b.calls.fetch[0];
      assert.equal(call.url, 'https://erp.example.test/api/resource/Visiting%20Cards');
      assert.equal(call.init.method, 'POST');
      assert.equal(call.init.headers.Authorization, 'token abc:def');
      assert.equal(call.init.headers['Content-Type'], 'application/json');
      const sent = JSON.parse(call.init.body);
      assert.equal(sent.status, 'Pending');
      assert.equal(sent.doctor, 'LEAD-0001');
      assert.equal(sent.addresses[0].clinic_name, 'Apollo Hospitals');
      assert.equal(b.calls.fetch.length, 1, 'no photo: no upload, and nothing else is written');
    });

    await test("403 / 417 with ERP's message: ERP's own words", async () => {
      const msg = JSON.stringify([JSON.stringify({ message: 'No permission for <b>Visiting Cards</b>' })]);
      for (const status of [403, 417]) {
        const b = boot({ fetch: answer(status, { _server_messages: msg }) });
        await assert.rejects(b.save.sendDoctorRequest(creds, { doctor_name: 'Dr Ravi' }), (e) => e.message === 'ERP said: No permission for Visiting Cards' && e.status === status);
      }
    });

    await test('no doctor name or no ERP login: nothing is sent', async () => {
      const b = boot({ fetch: answer(200, {}) });
      await assert.rejects(b.save.sendDoctorRequest(creds, { doctor: 'LEAD-0001' }), /doctor's name is missing/);
      await assert.rejects(b.save.sendDoctorRequest({}, { doctor_name: 'Dr Ravi' }), /no ERP login/);
      assert.equal(b.calls.fetch.length, 0);
    });
  }

  // ------------------------------------------- (c) no key -> Photon + Leaflet
  console.log('(c) no key / Google failing');
  const photonAnswer = {
    features: [{
      geometry: { coordinates: [80.2513, 13.0633] },
      properties: { name: 'Apollo Hospital', osm_key: 'amenity', osm_value: 'hospital', city: 'Chennai', state: 'Tamil Nadu', postcode: '600006', street: 'Greams Road' },
    }],
  };
  const photonFetch = async () => ({ ok: true, status: 200, json: async () => photonAnswer });

  await test('no key in ERP: Google goes off, map and search, and its loader is never called', async () => {
    const b = boot({ env: MAP_ENV, fetch: photonFetch });
    let told = 0;
    b.gm.onGoogleDown(() => { told += 1; });
    b.gm.preloadGoogle();
    const r = await b.loc.searchPlaces('apollo', null, {});
    assert.equal(b.gm.googleOn(), false);
    assert.equal(b.gm.googleMapOn(), false); // DoctorMapView then draws Leaflet
    assert.equal(told, 1, 'an open Map view is told');
    assert.equal(b.calls.keyReads.length, 1);
    assert.equal(r.google, undefined);
    assert.equal(r.results[0].name, 'Apollo Hospital');
    assert.ok(b.calls.fetch.every((c) => c.url.startsWith('https://photon.komoot.io/api/')));
    await assert.rejects(b.gm.sharedGoogleMap(), /off/);
    assert.equal(b.calls.importLibrary.length, 0);
    assert.equal(b.calls.setOptions.length, 0);
    assert.equal(b.calls.warn.length, 1);
  });

  await test('the key: read from ERP once, as the signed-in person, only when needed, and given to Google', async () => {
    const b = boot({ env: { ...MAP_ENV, NEXT_PUBLIC_GOOGLE_MAPS_KEY: 'backup-key' }, key: ' erp-key ', google: { places: {}, maps: {}, marker: {} } });
    assert.equal(b.calls.keyReads.length, 0, 'not asked before Google is needed');
    await Promise.all([b.gm.googleLib('places'), b.gm.googleLib('maps'), b.gm.googleLib('marker')]);
    assert.equal(b.calls.keyReads.length, 1);
    assert.equal(b.calls.keyReads[0].url, 'https://erp.test/api/method/survey_maps_key');
    assert.equal(b.calls.keyReads[0].init.headers.Authorization, 'token a:b');
    assert.equal(b.calls.setOptions.length, 1);
    assert.equal(b.calls.setOptions[0].key, 'erp-key', "ERP's key, not the backup");
  });

  await test('ERP failing, or with no key, or not signed in: the backup key, Google stays on, asked once', async () => {
    for (const o of [{ key: new Error('Failed to fetch') }, { key: '' }, { token: null, key: 'k' }]) {
      const pl = placesLib(() => ({ suggestions: [] }));
      const b = boot({ env: { ...MAP_ENV, NEXT_PUBLIC_GOOGLE_MAPS_KEY: 'backup-key' }, ...o, google: { places: pl.lib, maps: {} }, fetch: photonFetch });
      await b.gm.googleLib('maps');
      assert.equal((await b.loc.searchPlaces('apollo', null, {})).google, true);
      assert.equal(b.calls.setOptions[0].key, 'backup-key');
      assert.equal(b.gm.googleMapOn(), true);
      assert.ok(b.calls.keyReads.length <= 1);
      assert.equal(b.calls.fetch.length, 0, 'the free search is not used');
    }
  });

  await test('ERP not answering once: the free search for that search, then Google when ERP answers', async () => {
    let n = 0;
    const pl = placesLib(() => ({ suggestions: [] }));
    const b = boot({ env: MAP_ENV, key: () => { n += 1; return n === 1 ? new Error('Failed to fetch') : 'k'; }, google: { places: pl.lib }, fetch: photonFetch });
    const r = await b.loc.searchPlaces('apollo', null, {});
    assert.equal(r.google, undefined);
    assert.equal(r.results[0].name, 'Apollo Hospital');
    assert.equal(b.gm.googleSearchOn(), true);
    assert.equal((await b.loc.searchPlaces('apollo', null, {})).google, true);
  });

  await test('not signed in: ERP and Google are not asked', async () => {
    const b = boot({ env: MAP_ENV, token: null, key: 'k', fetch: photonFetch });
    await assert.rejects(b.gm.sharedGoogleMap(), /could not be read/);
    assert.equal(b.calls.keyReads.length, 0);
    assert.equal(b.calls.importLibrary.length, 0);
  });

  await test('a key but no map id: Google search on, map stays Leaflet', () => {
    const b = boot({ key: 'k' });
    assert.equal(b.gm.googleOn(), true);
    assert.equal(b.gm.googleMapOn(), false);
  });

  // A stand-in for Google's "places" library.
  function placesLib(answer) {
    const seen = [];
    class AutocompleteSessionToken { constructor() { this.n = seen.length + 1; } }
    return {
      seen,
      lib: {
        AutocompleteSessionToken,
        AutocompleteSuggestion: {
          fetchAutocompleteSuggestions: async (req) => {
            seen.push(req);
            return answer(req);
          },
        },
      },
    };
  }

  await test('with a key: Google suggestions, India, health types, near the rep, one token until the pick', async () => {
    const pl = placesLib(() => ({ suggestions: [{ placePrediction: prediction('Apollo Hospitals', 'Greams Road, Chennai, India', ['hospital'], { place: CHENNAI_HOSPITAL }) }] }));
    const b = boot({ env: MAP_ENV, key: 'test-key', google: { places: pl.lib }, fetch: photonFetch });
    const session = {};
    const r1 = await b.loc.searchPlaces('apol', [13.05, 80.25], session);
    const r2 = await b.loc.searchPlaces('apollo', [13.05, 80.25], session);
    assert.equal(r2.google, true);
    assert.equal(r2.results[0].name, 'Apollo Hospitals');
    assert.equal(r1.results.length, 1);
    const req = pl.seen[0];
    assert.deepEqual([...req.includedRegionCodes], ['in']);
    assert.deepEqual([...req.includedPrimaryTypes], ['hospital', 'doctor', 'medical_clinic', 'general_hospital', 'medical_center']);
    assert.deepEqual({ ...req.locationBias.center }, { lat: 13.05, lng: 80.25 });
    assert.equal(req.locationBias.radius, 20000);
    assert.equal(pl.seen[0].sessionToken, pl.seen[1].sessionToken, 'same session for the letters typed');
    assert.equal(b.calls.fetch.length, 0, 'Photon not asked');
    // The pick reads the details (Essentials only) and ends the session.
    let fields = null;
    const pred = r2.results[0].pred;
    pred.toPlace = () => ({ ...CHENNAI_HOSPITAL, fetchFields: async (o) => { fields = o.fields; } });
    const full = await b.loc.pickPlace(r2.results[0], session);
    assert.deepEqual([...fields], ['id', 'location', 'formattedAddress', 'addressComponents', 'types']);
    assert.equal(full.placeId, 'ChIJ-test-apollo-greams');
    assert.equal(full.city, 'Chennai');
    assert.equal(session.token, null, 'a new token after a pick');
    await b.loc.searchPlaces('kauvery', null, session);
    assert.notEqual(pl.seen[2].sessionToken, pl.seen[1].sessionToken);
    assert.equal(pl.seen[2].locationBias, undefined, 'no bias without the rep\'s location');
  });

  await test('with a key: one failed Google search -> Photon for that search, Google stays on', async () => {
    let n = 0;
    const pl = placesLib(() => {
      n += 1;
      if (n === 1) throw new Error('Network glitch');
      return { suggestions: [] };
    });
    const b = boot({ env: MAP_ENV, key: 'test-key', google: { places: pl.lib }, fetch: photonFetch });
    const r = await b.loc.searchPlaces('apollo', null, {});
    assert.equal(r.results[0].name, 'Apollo Hospital');
    assert.ok(b.calls.fetch[0].url.startsWith('https://photon.komoot.io/api/'));
    assert.equal(b.gm.googleOn(), true);
    const again = await b.loc.searchPlaces('apollo', null, {});
    assert.equal(again.google, true);
    assert.equal(b.calls.warn.length, 1);
  });

  await test('with a key: a quota / key refusal turns Google SEARCH off for the visit, the map stays, one warning', async () => {
    const pl = placesLib(() => { throw new Error('RESOURCE_EXHAUSTED: Quota exceeded for quota metric'); });
    const b = boot({ env: MAP_ENV, key: 'test-key', google: { places: pl.lib }, fetch: photonFetch });
    const r = await b.loc.searchPlaces('apollo', null, {});
    assert.equal(r.results[0].name, 'Apollo Hospital');
    assert.equal(b.gm.googleSearchOn(), false);
    assert.equal(b.gm.googleOn(), true, 'the map may still load');
    assert.equal(b.gm.googlePickerOn(), b.gm.googleMapOn(), 'picker map follows the map, not the search');
    await b.loc.searchPlaces('kauvery', null, {});
    assert.equal(pl.seen.length, 1, 'Google not asked again');
    assert.equal(b.calls.warn.length, 1);
  });

  await test('with a key: Google failing to load turns it off; the Map view is told', async () => {
    const b = boot({ env: MAP_ENV, key: 'test-key', google: { maps: new Error('script failed'), places: new Error('script failed') } });
    let told = 0;
    b.gm.onGoogleDown(() => { told += 1; });
    await assert.rejects(b.gm.sharedGoogleMap());
    assert.equal(b.gm.googleMapOn(), false);
    assert.equal(told, 1);
  });

  // ------------------------------------- the one Google map in the Map view
  console.log('The one Google map, lent to each Map view');

  // A stand-in for a page box: append / remove move it like the real DOM.
  function box(w, h, inPage = true) {
    const n = {
      childNodes: [], parentNode: null, style: {}, w, h, inPage,
      get isConnected() { return n.parentNode ? n.parentNode.isConnected : n.inPage; },
      get clientWidth() { return n.w != null ? (n.isConnected ? n.w : 0) : (n.parentNode && n.isConnected ? n.parentNode.clientWidth : 0); },
      get clientHeight() { return n.h != null ? (n.isConnected ? n.h : 0) : (n.parentNode && n.isConnected ? n.parentNode.clientHeight : 0); },
      appendChild(c) {
        if (c.parentNode) c.parentNode.removeChild(c);
        n.childNodes.push(c);
        c.parentNode = n;
        return c;
      },
      removeChild(c) {
        n.childNodes = n.childNodes.filter((x) => x !== c);
        c.parentNode = null;
        return c;
      },
      addEventListener() {}, removeEventListener() {},
      querySelector: (sel) => (sel === '.gm-style' && n.drawn ? {} : null),
    };
    return n;
  }

  function fakeGoogle() {
    const made = [];
    class GMap {
      constructor(div, o) {
        this.div = div;
        this.o = o;
        this.on = {};
        this.z = o.zoom;
        this.c = o.center;
        made.push(this);
      }
      addListener(name, fn) {
        (this.on[name] = this.on[name] || new Set()).add(fn);
        return { remove: () => this.on[name].delete(fn) };
      }
      fire(name) {
        if (name === 'tilesloaded') this.div.drawn = true;
        (this.on[name] || []).forEach((fn) => fn());
      }
      getZoom() { return this.z; }
      setZoom(z) { this.z = z; }
      getCenter() { const c = this.c; return { lat: () => c.lat, lng: () => c.lng }; }
      setCenter(c) { this.c = c; }
      panTo(c) { this.c = c; }
    }
    class AdvancedMarkerElement { constructor(o) { Object.assign(this, o); } addEventListener() {} }
    class MarkerClusterer { constructor(o) { this.o = o; } setMap() {} render() {} }
    class Cluster { constructor(o) { Object.assign(this, o); } }
    return {
      made,
      google: { maps: { Map: GMap }, marker: { AdvancedMarkerElement } },
      clusterer: { MarkerClusterer, Cluster },
    };
  }

  function fakeTimers() {
    const list = [];
    return {
      list,
      set: (fn, ms) => { const t = { fn, ms, on: true }; list.push(t); return t; },
      clear: (t) => { if (t) t.on = false; },
      runAll() { list.splice(0).forEach((t) => t.on && t.fn()); },
    };
  }

  function bootMap() {
    const g = fakeGoogle();
    const timers = fakeTimers();
    const b = boot({ env: MAP_ENV, key: 'test-key', google: g.google, clusterer: g.clusterer, timers, document: { createElement: () => box(null, null, false) } });
    return { ...b, made: g.made, timers };
  }

  // What DoctorMapView's effect does for one opening of the Map view.
  function openView(b, host) {
    const v = { dead: false, ctl: null };
    v.done = b.gmap.loadGoogleDoctorMap(host, { onPick() {}, alive: () => !v.dead }).then((c) => {
      if (v.dead || !c) { if (c) c.destroy(); return; }
      v.ctl = c;
    });
    v.close = () => { v.dead = true; if (v.ctl) v.ctl.destroy(); };
    return v;
  }

  await test('dev double opening (open, close, open at once): the map stays in the box', async () => {
    const b = bootMap();
    const host = box(791, 558);
    const first = openView(b, host);
    first.close(); // React's development check closes it straight away...
    const second = openView(b, host); // ...and opens it again
    await Promise.all([first.done, second.done]);
    assert.equal(host.childNodes.length, 1, 'the map is in the box');
    assert.ok(second.ctl, 'the open view has the map');
    assert.equal(b.made.length, 1, 'one Google map');
  });

  await test('an older view closing late never takes the map out of a newer view', async () => {
    const b = bootMap();
    const host1 = box(791, 558);
    const host2 = box(791, 558);
    const a = openView(b, host1);
    await a.done;
    const c = openView(b, host2);
    await c.done;
    a.close();
    assert.equal(host2.childNodes.length, 1);
    assert.equal(host1.childNodes.length, 0);
    assert.equal(b.made.length, 1);
  });

  await test('List -> Map -> List -> Map (and a filter reload): the map shows every time, one map', async () => {
    const b = bootMap();
    for (let i = 0; i < 4; i += 1) {
      const host = box(791, 558); // a new box each time the view opens
      const v = openView(b, host);
      await v.done;
      assert.equal(host.childNodes.length, 1, `opening ${i + 1}: the map is in the box`);
      v.ctl.update({ docs: [{ key: 'L1', lat: 13.08, lng: 80.27, name: 'Dr A', initials: 'A' }], me: null, sel: 'L1', reduced: true, card: false });
      b.made[0].fire('tilesloaded');
      v.close();
      assert.equal(host.childNodes.length, 0, 'closing gives the map back');
    }
    assert.equal(b.made.length, 1, 'one Google map for the visit');
    b.timers.runAll();
    assert.equal(b.gm.googleMapOn(), true);
    assert.equal(b.calls.warn.length, 0);
  });

  await test('the map never draws within 8 s: the free map for the visit, one warning, the view is told', async () => {
    const b = bootMap();
    let told = 0;
    b.gm.onGoogleDown(() => { told += 1; });
    const v = openView(b, box(791, 558));
    await v.done;
    assert.equal(b.timers.list[0].ms, 8000);
    b.timers.runAll();
    assert.equal(b.gm.googleMapOn(), false);
    assert.equal(b.gm.googleOn(), true, "Google's search stays on");
    assert.equal(told, 1);
    assert.equal(b.calls.warn.length, 1);
    assert.match(b.calls.warn[0], /didn't draw within 8 seconds/);
  });

  await test('the map drew: no fallback', async () => {
    const b = bootMap();
    const v = openView(b, box(791, 558));
    await v.done;
    b.made[0].fire('idle');
    b.timers.runAll();
    assert.equal(b.gm.googleMapOn(), true);
  });

  // ----------------------------------------------------- GPS clinic + maths
  console.log('GPS clinic and map maths');
  {
    const { loc, gmap } = boot();
    await test('GPS clinic name: Title Case, one "Dr"', () => {
      assert.equal(loc.gpsClinicName('Dr. RAMESH KUMAR'), 'Dr Ramesh Kumar Clinic');
      assert.equal(loc.gpsClinicName('dr dr k.r. singh'), 'Dr K.R. Singh Clinic');
      assert.equal(loc.gpsClinicName('Drishti Rao'), 'Dr Drishti Rao Clinic');
      assert.equal(loc.gpsClinicName(''), 'Clinic');
    });

    await test('GPS place: Photon reverse town, GPS point at 6 decimals, no place id', () => {
      const p = loc.gpsPlace('Dr Anitha', [9.93120049, 78.09183021], { street: 'Bypass Road', housenumber: '12', locality: 'Ponmeni', city: 'Madurai', state: 'Tamil Nadu', postcode: '625016' });
      assert.equal(p.name, 'Dr Anitha Clinic');
      assert.equal(p.kind, 'Clinic');
      assert.deepEqual([...p.ll], [9.9312, 78.09183]);
      assert.equal(p.city, 'Madurai');
      assert.equal(p.line1, '12 Bypass Road');
      assert.equal(p.line2, 'Ponmeni');
      assert.equal(p.placeId, undefined);
      assert.equal(loc.gpsPlace('Dr Anitha', [9.93, 78.09], { street: 'Bypass Road' }), null, 'no town -> null');
    });

    await test('GPS place city: Photon\'s city, never the area ("Guindy" -> Chennai); the area goes to line 2', () => {
      const { save } = boot();
      const ll = [13.0067, 80.2206];
      // Photon answers with the suburb itself: its name is the area, not the city.
      const a = loc.gpsPlace('Dr Ravi', ll, { osm_value: 'suburb', name: 'Guindy', street: 'Mount Road', housenumber: '12', city: 'Chennai', county: 'Chennai District', state: 'Tamil Nadu', postcode: '600032' });
      assert.equal(a.city, 'Chennai');
      assert.equal(a.line2, 'Guindy');
      const body = save.clinicRequestRow('LEAD-0001', a);
      assert.equal(body.city, 'Chennai');
      assert.equal(body.address_line1, '12 Mount Road');
      assert.equal(body.address_line2, 'Guindy');
      // No street: ERP needs line 1, so the area moves up to it (never lost, never the city).
      const a2 = loc.gpsPlace('Dr Ravi', ll, { osm_value: 'suburb', name: 'Guindy', city: 'Chennai' });
      const body2 = save.clinicRequestRow('LEAD-0001', a2);
      assert.equal(body2.city, 'Chennai');
      assert.equal(body2.address_line1, 'Guindy');
      assert.equal(body2.address_line2, undefined, 'an empty line 2 is left out');
      // No city from Photon: the county without "District", the suburb still the area.
      const b = loc.gpsPlace('Dr Ravi', ll, { osm_value: 'suburb', name: 'Guindy', county: 'Chennai District', state: 'Tamil Nadu' });
      assert.equal(b.city, 'Chennai');
      assert.equal(b.line2, 'Guindy');
      // A district field as the area, the city from Photon.
      const c = loc.gpsPlace('Dr Ravi', ll, { osm_value: 'house', street: 'Mount Road', district: 'Guindy', city: 'Chennai' });
      assert.equal(c.city, 'Chennai');
      assert.equal(c.line2, 'Guindy');
      assert.equal(c.line1, 'Mount Road');
      // No city, county: the district (without "District").
      assert.equal(loc.gpsPlace('Dr Ravi', ll, { osm_value: 'house', district: 'Tiruvallur District' }).city, 'Tiruvallur');
      // Only a locality: that is the town.
      const e = loc.gpsPlace('Dr Ravi', ll, { osm_value: 'house', locality: 'Ponmeni' });
      assert.equal(e.city, 'Ponmeni');
      assert.equal(e.line2, '', 'the area is not repeated as line 2');
      // The spot IS a town: its own name.
      assert.equal(loc.gpsPlace('Dr Ravi', ll, { osm_value: 'town', name: 'Gobichettipalayam', county: 'Erode' }).city, 'Gobichettipalayam');
    });

    await test('Google map pixels match Leaflet / Web Mercator', () => {
      const o = gmap.project(0, 0, 0);
      assert.ok(Math.abs(o.x - 128) < 1e-9 && Math.abs(o.y - 128) < 1e-9);
      const p = gmap.project(13.0827, 80.2707, 12);
      const back = gmap.unproject(p.x, p.y, 12);
      assert.ok(Math.abs(back.lat - 13.0827) < 1e-9 && Math.abs(back.lng - 80.2707) < 1e-9);
      // One doctor: zoom 14 on it, as Leaflet's fitBounds(maxZoom 14).
      const v = gmap.fitView([[13.0827, 80.2707]], 400, 600, { top: 0, left: 0, right: 0, bottom: 0 }, 14);
      assert.equal(v.zoom, 14);
      assert.ok(Math.abs(v.center.lat - 13.0827) < 1e-9);
      // Chennai to Madurai in a phone-sized box (280 x 390 px free): about
      // 196 x 296 px at zoom 7, twice that at zoom 8, so zoom 7.
      const w = gmap.fitView([[13.0827, 80.2707], [9.9252, 78.1198]], 360, 500, { top: 70, left: 40, right: 40, bottom: 40 }, 14);
      assert.equal(w.zoom, 7);
    });
  }

  // ------------------------------------------- the clinic save switch
  console.log('Clinic save switch (NEXT_PUBLIC_DOCTOR_CLINIC_SAVE)');
  {
    const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
    const entry = (yaml, name) => {
      const m = yaml.match(new RegExp(`variable: ${name}\\s*\\n\\s*value: ("?)([^"\\n]*)\\1\\s*\\n\\s*availability: \\[([^\\]]*)\\]`));
      return m ? { value: m[2], availability: m[3].replace(/\s+/g, '') } : null;
    };

    await test('app-uat "1", live "0" (both BUILD + RUNTIME), .env.example empty', () => {
      assert.deepEqual(entry(read('apphosting.yaml'), 'NEXT_PUBLIC_DOCTOR_CLINIC_SAVE'), { value: '1', availability: 'BUILD,RUNTIME' });
      assert.deepEqual(entry(read('apphosting.prod.yaml'), 'NEXT_PUBLIC_DOCTOR_CLINIC_SAVE'), { value: '0', availability: 'BUILD,RUNTIME' });
      assert.match(read('.env.example'), /^NEXT_PUBLIC_DOCTOR_CLINIC_SAVE=$/m);
    });

    await test('/doctor-new: clinic saves follow the switch; saveToErp (wizard, Inactivate) stays false', () => {
      const s = read('components/screens/DoctorNew.jsx');
      assert.match(s, /saveToErp=\{false\}/);
      assert.match(s, /saveClinicsToErp=\{process\.env\.NEXT_PUBLIC_DOCTOR_CLINIC_SAVE === "1"\}/);
    });

    await test('every screen that opens the clinic section has the same switch', () => {
      for (const f of ['components/screens/Doctor.jsx', 'components/screens/DoctorDetail.jsx']) {
        assert.match(read(f), /saveClinicsToErp=\{process\.env\.NEXT_PUBLIC_DOCTOR_CLINIC_SAVE === ['"]1['"]\}/, f);
      }
      assert.match(read('components/DoctorDetail/sections/Hero.jsx'), /saveClinicsToErp: !!props\.saveClinicsToErp/);
    });

    await test('the clinic section reads only saveClinicsToErp; Inactivate only saveToErp; the wizard either', () => {
      for (const f of ['components/DoctorLocationsSheet.jsx', 'components/DoctorPeekDialog.jsx', 'components/DoctorCard.jsx']) {
        assert.doesNotMatch(read(f), /\bsaveToErp\b/, f);
      }
      const list = read('components/DoctorList.jsx');
      assert.match(list, /<AddDoctorWizard[^>]*saveToErp=\{Boolean\(saveToErp \|\| saveClinicsToErp\)\}/);
      assert.match(list, /useSelection\(\{[^}]*\bsaveToErp\b/);
      assert.match(list, /saveClinicsToErp: saveClinicsToErp \? true : undefined/);
      assert.doesNotMatch(list, /saveToErp: saveToErp/, 'the popups no longer get saveToErp');
    });
  }

  console.log(`\n${passed} passed`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
