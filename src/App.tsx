import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Menu, X } from 'lucide-react';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import { PublicDiscovery } from './components/PublicDiscovery';
import { CustomerPortal } from './components/CustomerPortal';
import { StaffDashboard } from './components/StaffDashboard';
import type {
  AllocationRecord,
  AppUserRecord,
  FaqItem,
  GalleryItem,
  TestimonialItem,
  VenuePackage,
  VenueSpace,
} from './types/eventhall';

type AppView = 'public' | 'portal' | 'staff';

export default function App() {
  const [view, setView] = useState<AppView>('public');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [appUser, setAppUser] = useState<AppUserRecord | null>(null);

  const [spaces, setSpaces] = useState<VenueSpace[]>([]);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [packages, setPackages] = useState<VenuePackage[]>([]);
  const [faqs, setFaqs] = useState<FaqItem[]>([]);
  const [testimonials, setTestimonials] = useState<TestimonialItem[]>([]);
  const [busyBlocks, setBusyBlocks] = useState<AllocationRecord[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [lastInquiryRef, setLastInquiryRef] = useState<string>('');
  const [lastInquiryEmail, setLastInquiryEmail] = useState<string>('');

  const loadCatalog = useCallback(async () => {
    try {
      const [catRes, schedRes] = await Promise.all([
        fetch('/api/v1/catalog'),
        fetch('/api/v1/public-schedule'),
      ]);
      if (!catRes.ok) {
        throw new Error('Failed to load EventHall catalog.');
      }
      const catData = await catRes.json();
      setSpaces(catData.spaces ?? []);
      setGallery(catData.gallery ?? []);
      setPackages(catData.packages ?? []);
      setFaqs(catData.faqs ?? []);
      setTestimonials(catData.testimonials ?? []);

      if (schedRes.ok) {
        const schedData = await schedRes.json();
        setBusyBlocks(schedData.blocks ?? []);
      }
      setCatalogError(null);
    } catch (err) {
      setCatalogError(err instanceof Error ? err.message : 'Unable to connect to venue service.');
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const res = await authFetch('/api/v1/auth/sync', { method: 'POST' });
          if (res.ok) {
            const data = await res.json();
            setAppUser(data.user);
          }
        } catch {
          // ignore transient sync error
        }
      } else {
        setAppUser(null);
      }
    });
    return () => unsub();
  }, []);

  function navigateToSection(sectionId: string) {
    setView('public');
    setMobileMenuOpen(false);
    setTimeout(() => {
      document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  }

  function handleCheckDateCta() {
    if (view !== 'public') {
      navigateToSection('inquire');
    } else {
      document.getElementById('inquire')?.scrollIntoView({ behavior: 'smooth' });
    }
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#0B0D12] text-[#F4EFE6]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0D12]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => {
              setView('public');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="font-display text-2xl font-semibold tracking-tight text-[#F4EFE6] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D4B475] rounded"
          >
            EventHall
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#A6A095]">
            <button
              type="button"
              onClick={() => navigateToSection('spaces')}
              className="hover:text-[#F4EFE6] transition-colors whitespace-nowrap shrink-0"
            >
              Spaces
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('gallery')}
              className="hover:text-[#F4EFE6] transition-colors whitespace-nowrap shrink-0"
            >
              Gallery
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('packages')}
              className="hover:text-[#F4EFE6] transition-colors whitespace-nowrap shrink-0"
            >
              Packages
            </button>
            <button
              type="button"
              onClick={() => {
                setView('portal');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                view === 'portal' ? 'text-[#D4B475] underline underline-offset-4' : 'hover:text-[#F4EFE6]'
              }`}
            >
              My Event
            </button>
            <button
              type="button"
              onClick={() => {
                setView('staff');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`transition-colors whitespace-nowrap shrink-0 ${
                view === 'staff' ? 'text-[#D4B475] underline underline-offset-4' : 'hover:text-[#F4EFE6]'
              }`}
            >
              Staff
            </button>
          </nav>

          {/* Zone 3: 1 primary CTA button */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleCheckDateCta}
              className="hidden sm:inline-flex items-center justify-center rounded-lg bg-[#D4B475] px-4 py-2 text-xs font-semibold text-[#0B0D12] hover:bg-[#E2C68D] transition-colors whitespace-nowrap shrink-0"
            >
              Check Your Date
            </button>
            <button
              type="button"
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden rounded-lg p-2.5 text-[#F4EFE6] hover:bg-[#171C28]"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden border-t border-white/10 bg-[#121620] px-6 py-4 space-y-2 text-sm font-medium">
            <button
              type="button"
              onClick={() => navigateToSection('spaces')}
              className="block w-full text-left py-2 text-[#F4EFE6]"
            >
              Spaces
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('gallery')}
              className="block w-full text-left py-2 text-[#F4EFE6]"
            >
              Gallery
            </button>
            <button
              type="button"
              onClick={() => navigateToSection('packages')}
              className="block w-full text-left py-2 text-[#F4EFE6]"
            >
              Packages
            </button>
            <button
              type="button"
              onClick={() => {
                setView('portal');
                setMobileMenuOpen(false);
              }}
              className="block w-full text-left py-2 text-[#F4EFE6]"
            >
              My Event
            </button>
            <button
              type="button"
              onClick={() => {
                setView('staff');
                setMobileMenuOpen(false);
              }}
              className="block w-full text-left py-2 text-[#F4EFE6]"
            >
              Staff Operations
            </button>
            <button
              type="button"
              onClick={handleCheckDateCta}
              className="mt-2 w-full rounded-lg bg-[#D4B475] px-4 py-2.5 text-xs font-semibold text-[#0B0D12]"
            >
              Check Your Date
            </button>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {catalogLoading ? (
          <div className="mx-auto max-w-6xl px-6 py-20 space-y-6">
            <div className="h-96 rounded-xl bg-[#121620] animate-pulse" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="h-44 rounded-xl bg-[#121620] animate-pulse" />
              <div className="h-44 rounded-xl bg-[#121620] animate-pulse" />
              <div className="h-44 rounded-xl bg-[#121620] animate-pulse" />
            </div>
          </div>
        ) : catalogError ? (
          <div className="mx-auto max-w-xl px-6 py-24 text-center space-y-4">
            <h1 className="font-display text-3xl text-[#F4EFE6]">Temporarily Unable to Load Venue Catalog</h1>
            <p className="text-sm text-[#A6A095]">{catalogError}</p>
            <button
              type="button"
              onClick={() => {
                setCatalogLoading(true);
                loadCatalog();
              }}
              className="rounded-lg bg-[#D4B475] px-5 py-2.5 text-sm font-semibold text-[#0B0D12]"
            >
              Retry Connection
            </button>
          </div>
        ) : view === 'public' ? (
          <PublicDiscovery
            spaces={spaces}
            gallery={gallery}
            packages={packages}
            faqs={faqs}
            testimonials={testimonials}
            busyBlocks={busyBlocks}
            onInquiryCreated={(ref, email) => {
              setLastInquiryRef(ref);
              setLastInquiryEmail(email);
              loadCatalog();
            }}
            onNavigatePortal={() => {
              setView('portal');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        ) : view === 'portal' ? (
          <CustomerPortal
            firebaseUser={firebaseUser}
            appUser={appUser}
            spaces={spaces}
            initialLookupRef={lastInquiryRef}
            initialLookupEmail={lastInquiryEmail}
            onGoExplore={() => setView('public')}
          />
        ) : (
          <StaffDashboard
            firebaseUser={firebaseUser}
            appUser={appUser}
            spaces={spaces}
            packages={packages}
            onCatalogUpdated={loadCatalog}
          />
        )}
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-white/10 bg-[#0E121A]">
        <div className="mx-auto max-w-7xl px-6 py-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#A6A095]">
          <div className="space-y-1">
            <p className="font-display text-lg font-semibold text-[#F4EFE6]">EventHall</p>
            <p>480 Elmwood Avenue · Private Tours Tue–Sun · concierge@eventhall.studio</p>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <button type="button" onClick={() => navigateToSection('spaces')} className="hover:text-[#F4EFE6]">
              Spaces
            </button>
            <button type="button" onClick={() => navigateToSection('packages')} className="hover:text-[#F4EFE6]">
              Packages
            </button>
            <button type="button" onClick={() => setView('portal')} className="hover:text-[#F4EFE6]">
              My Event
            </button>
            {firebaseUser ? (
              <button type="button" onClick={() => logOut()} className="hover:text-[#F4EFE6]">
                Sign Out ({firebaseUser.email})
              </button>
            ) : (
              <button type="button" onClick={() => signInWithGoogle()} className="hover:text-[#F4EFE6]">
                Account Sign In
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
