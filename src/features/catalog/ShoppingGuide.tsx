import { useState } from 'react';
import type { Outlet, Product } from '../../shared/types/domain';
import { useI18n } from '../../app/i18n';
import { ProductImageFrame } from '../../shared/ui/Primitives';
import { getCategoryPreviewImage } from './productPreview';
import type { Collection } from './merchandising';

export function ShoppingGuide({ collections, products, outlets, onSelectProduct }: {
  collections: Collection[];
  products: Product[];
  outlets: Outlet[];
  onSelectProduct: (slug: string) => void;
}) {
  const { locale } = useI18n();
  const bn = locale === 'bn';
  const [collectionId, setCollectionId] = useState('');
  const [city, setCity] = useState('');
  const selected = collections.find(c => c.id === collectionId) ?? collections[0];
  const cities = [...new Set(outlets.map(o => o.district || o.division))].sort();
  const visible = selected ? selected.productIds.map(id => products.find(p => p.id === id)).filter((p): p is Product => !!p) : [];
  return <div className="space-y-10">
    {selected && <section className="space-y-4">
      <h2 className="text-2xl font-semibold">{bn ? 'কালেকশন ও কাপড়' : 'Shop collections and fabrics'}</h2>
      <div className="flex flex-wrap gap-2">{collections.map(c => <button key={c.id} type="button"
        aria-pressed={c.id === selected.id} onClick={() => setCollectionId(c.id)}
        className={`rounded-full border px-4 py-2 ${c.id === selected.id ? 'bg-stone-900 text-white' : 'bg-white'}`}>
        {bn ? c.bn : c.en}</button>)}</div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{visible.map(p => <button key={p.id} type="button"
        onClick={() => onSelectProduct(p.slug)} className="overflow-hidden rounded-xl border text-left">
        <div className="aspect-[4/3]"><ProductImageFrame src={getCategoryPreviewImage(p.categoryId)} alt={bn ? p.nameBn : p.nameEn} /></div>
        <span className="block p-3 font-medium">{bn ? p.nameBn : p.nameEn}</span>
      </button>)}</div>
    </section>}
    {outlets.length > 0 && <section className="space-y-4 rounded-2xl bg-stone-100 p-5">
      <h2 className="text-2xl font-semibold">{bn ? 'শোরুম খুঁজুন' : 'Find a store'}</h2>
      <label className="block">{bn ? 'জেলা' : 'District'} <select className="ml-2 rounded border bg-white p-2" value={city} onChange={e => setCity(e.target.value)}>
        <option value="">{bn ? 'সব জেলা' : 'All districts'}</option>
        {cities.map(c => <option key={c}>{c}</option>)}
      </select></label>
      <div className="grid gap-3 md:grid-cols-3">{outlets.filter(o => !city || (o.district || o.division) === city).map(o => <article key={o.id} className="rounded-xl bg-white p-4">
        <h3 className="font-semibold">{bn ? o.nameBn : o.nameEn}</h3>
        <p className="text-sm">{o.address}</p><p className="text-sm">{o.hours}</p>
        {o.phone && <a className="text-sm underline" href={`tel:${o.phone}`}>{o.phone}</a>}
      </article>)}</div>
    </section>}
  </div>;
}


