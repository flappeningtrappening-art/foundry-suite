"use client";

import React, { useState, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Mic, Upload, FileText, Play, CheckCircle2, Loader2, List, Trash2, Search, Download, ShieldCheck } from "lucide-react";
import Link from "next/link";
import Papa from "papaparse";
import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { useReactToPrint } from "react-to-print";

function Alert({ title, message }: { title: string; message: string }) {
  return (
    <div
      className="bg-destructive/10 border border-destructive/50 text-destructive dark:border-destructive/80 rounded-lg p-4"
      role="alert"
    >
      <h5 className="font-bold">{title}</h5>
      <p className="text-sm">{message}</p>
    </div>
  );
}

export function GeneratorPage({ user }: { user: any }) {
  const [activeTab, setActiveTab] = useState<"single" | "bulk">("single");
  const [formData, setFormData] = useState({
    address: "",
    beds: "",
    baths: "",
    sqft: "",
    price: "",
    features: "",
    tone: "Professional",
  });
  const [generatedListing, setGeneratedListing] = useState("");
  const [analysisCitations, setAnalysisCitations] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isQuotaExceeded, setIsQuotaExceeded] = useState(false);
  const [styles, setStyles] = useState<any[]>([]);
  const [selectedStyleId, setSelectedStyleId] = useState<string>("");

  // Document State
  const [documents, setDocuments] = useState<any[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  
  // Bulk Mode State
  const [csvData, setCsvData] = useState<any[]>([]);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [mappings, setMappings] = useState({
    address: "",
    price: "",
    features: ""
  });
  const [bulkResults, setBulkResults] = useState<{ address: string; listing: string; status: "pending" | "processing" | "completed" | "error" }[]>([]);
  const [currentBulkIndex, setCurrentBulkIndex] = useState(-1);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const supabase = createClient();
  const reportRef = useRef<HTMLDivElement>(null);
  const handlePrint = useReactToPrint({
    contentRef: reportRef,
    documentTitle: `FOUNDRY_REALTY_LISTING_${new Date().getTime()}`,
  });

  useEffect(() => {
    async function loadStyles() {
      if (user) {
        const { data } = await supabase.from("voice_profiles").select("*");
        setStyles(data || []);
      }
    }
    loadStyles();
  }, [user]);

  // Handle Document Polling (Reusable from Intel)
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(loadDocuments, 5000);
    return () => clearInterval(interval);
  }, [user]);

  const loadDocuments = async () => {
    const { data } = await supabase
      .from("case_documents")
      .select("*")
      .order("created_at", { ascending: false });
    setDocuments(data || []);
  };

  const handleUpgrade = async () => {
    setIsLoading(true);
    try {
      const response = await fetch("/api/checkout", { method: "POST" });
      const data = await response.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error(data.error || "Failed to create checkout session");
      }
    } catch (err: any) {
      setError(err.message);
      setIsLoading(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | React.ChangeEvent<HTMLTextAreaElement>["target"] | HTMLSelectElement>) => {
    const { id, value } = e.target;
    setFormData((prev) => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);
    setGeneratedListing("");
    setAnalysisCitations([]);
    setError(null);
    setIsQuotaExceeded(false);

    try {
      const response = await fetch("/api/generate-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          ...formData, 
          styleId: selectedStyleId,
          documentIds: documents.map(d => d.id) // Pass uploaded documents
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        if (data.isQuotaExceeded) setIsQuotaExceeded(true);
        throw new Error(data.error || "Something went wrong.");
      }
      setGeneratedListing(data.listing);
      setAnalysisCitations(data.sources || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    setIsUploading(true);
    try {
      const filePath = `${user.id}/realty/${Date.now()}-${file.name}`;
      const { data: uploadData, error: uploadError } = await supabase.storage
        .from("case-files")
        .upload(filePath, file);

      if (uploadError) {
        console.error("Supabase Storage Error Details:", uploadError);
        alert(`UPLOAD ERROR: ${uploadError.message} (${(uploadError as any).statusCode || 'No Status'})`);
        return;
      }

      const { data: docRecord, error: dbError } = await supabase
        .from("case_documents")
        .insert({
          user_id: user.id,
          file_name: file.name,
          file_type: file.type,
          storage_path: filePath,
          metadata: { status: "indexing", source: "realty" }
        })
        .select()
        .single();

      if (dbError) {
        console.error("Supabase DB Error Details:", dbError);
        alert(`DATABASE ERROR: ${dbError.message}`);
        return;
      }

      await fetch("/api/digest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: docRecord.id })
      });

      await loadDocuments();
    } catch (err: any) {
      console.error("General Upload Catch:", err);
      alert(`SYSTEM ERROR: ${err.message || "Check console for details"}`);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteDoc = async (id: string) => {
    if (!confirm("Delete this document?")) return;
    await fetch("/api/document/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ documentId: id })
    });
    await loadDocuments();
  };

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const headers = results.meta.fields || [];
        setCsvHeaders(headers);
        setCsvData(results.data as any[]);
        setBulkResults([]);
        setBulkError(null);

        const findHeader = (candidates: string[]) =>
          headers.find((h) => candidates.some((c) => h.toLowerCase().includes(c))) || "";

        setMappings({
          address: findHeader(["address", "property", "street"]),
          price: findHeader(["price", "list"]),
          features: findHeader(["feature", "description", "notes"]),
        });
        e.target.value = "";
      },
    });
  };

  const downloadBulkResults = () => {
    const csv = Papa.unparse(bulkResults.map(r => ({
      Address: r.address,
      Generated_Listing: r.listing,
      Status: r.status,
    })));
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.body.appendChild(document.createElement("a"));
    link.href = URL.createObjectURL(blob);
    link.download = `bulk_listings_${new Date().getTime()}.csv`;
    link.click();
    link.remove();
  };

  const startBulkGeneration = async () => {
    if (!mappings.address || csvData.length === 0) return;

    setIsLoading(true);
    setBulkError(null);
    setIsQuotaExceeded(false);

    const rows = csvData.filter((row) => String(row[mappings.address] || "").trim());
    const initialResults = rows.map((row) => ({
      address: String(row[mappings.address] || "").trim(),
      listing: "",
      status: "pending" as const,
    }));

    setBulkResults(initialResults);

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      setCurrentBulkIndex(i);
      setBulkResults(prev => prev.map((res, idx) => i === idx ? { ...res, status: "processing" } : res));

      try {
        const response = await fetch("/api/generate-listing", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            address: initialResults[i].address,
            beds: formData.beds,
            baths: formData.baths,
            sqft: formData.sqft,
            price: (mappings.price && row[mappings.price]) || formData.price,
            features: (mappings.features && row[mappings.features]) || formData.features,
            tone: formData.tone,
            styleId: selectedStyleId,
            documentIds: documents.map(d => d.id),
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          if (data.isQuotaExceeded) {
            setIsQuotaExceeded(true);
            setBulkError("Free limit reached. Upgrade to Pro to finish the batch.");
            setIsLoading(false);
            setCurrentBulkIndex(-1);
            return;
          }
          throw new Error(data.error || "Generation failed");
        }

        setBulkResults(prev => prev.map((res, idx) => i === idx ? { ...res, listing: data.listing, status: "completed" } : res));
      } catch (err: any) {
        setBulkResults(prev => prev.map((res, idx) => i === idx ? { ...res, status: "error" } : res));
      }
    }
    setIsLoading(false);
    setCurrentBulkIndex(-1);
  };

  // Helper to render text with interactive citations (Reusable from Intel)
  const renderContentWithCitations = (content: any): React.ReactNode => {
    if (typeof content === 'string') {
      const parts = content.split(/(\[Source: "[^"]+", Page: \d+\])/g);
      return parts.map((part, i) => {
        const match = part.match(/\[Source: "([^"]+)", Page: (\d+)\]/);
        if (match) {
          const [full, fileName, page] = match;
          const citation = analysisCitations.find(c => 
            c.file_name === fileName && c.page === parseInt(page)
          );

          return (
            <span key={i} className="group relative inline-block">
              <span className="cursor-help font-bold text-primary underline decoration-dotted underline-offset-4 hover:text-primary/80 transition-colors">
                {full}
              </span>
              {citation && (
                <span className="pointer-events-none absolute bottom-full left-1/2 mb-3 w-80 -translate-x-1/2 rounded-xl bg-card p-4 text-xs leading-relaxed text-card-foreground shadow-2xl border border-primary/20 opacity-0 transition-all group-hover:opacity-100 z-[100] translate-y-2 group-hover:translate-y-0">
                  <span className="block font-bold mb-2 border-b border-primary/10 pb-1 flex justify-between uppercase tracking-tighter text-primary">
                    <span>Source Verification</span>
                    <span className="opacity-50">Page {page}</span>
                  </span>
                  <span className="italic text-muted-foreground block mb-3 font-serif line-clamp-6 leading-normal">
                    "...{citation.content.replace(/\[Page: \d+\]/, "").trim()}..."
                  </span>
                  <span className="flex items-center gap-2 text-[10px] text-muted-foreground font-bold uppercase tracking-widest">
                    <FileText className="h-3 w-3" /> {fileName}
                  </span>
                  <span className="absolute left-1/2 top-full -translate-x-1/2 border-8 border-transparent border-t-card"></span>
                </span>
              )}
            </span>
          );
        }
        return part;
      });
    }
    if (Array.isArray(content)) {
      return content.map((child, i) => <React.Fragment key={i}>{renderContentWithCitations(child)}</React.Fragment>);
    }
    if (content?.props?.children) {
        return React.cloneElement(content, {
            children: renderContentWithCitations(content.props.children)
        });
    }
    return content;
  };

  if (!user) {
    return (
      <div className="flex flex-col items-center justify-center w-full flex-1 px-20 text-center py-20">
        <h1 className="text-4xl font-bold mb-4">FOUNDRY REALTY</h1>
        <p className="mb-6">Log in to automate your property marketing suite.</p>
        <Button asChild><Link href="/login">Log In</Link></Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center w-full p-4 md:p-8 max-w-7xl mx-auto" suppressHydrationWarning>
      <div className="flex items-center justify-between w-full mb-8">
        <div>
          <h1 className="text-4xl font-bold italic tracking-tighter">FOUNDRY REALTY</h1>
          <p className="text-muted-foreground uppercase text-xs tracking-widest font-semibold">Property Listing Writer</p>
        </div>
        <Button variant="ghost" asChild><Link href="/voice-lab"><Mic className="mr-2 h-4 w-4" /> Voice Lab</Link></Button>
      </div>

      {isQuotaExceeded && (
        <Card className="mb-8 border-primary bg-primary/5 w-full">
          <CardHeader>
            <CardTitle>Free Limit Reached</CardTitle>
            <CardDescription>
              You have used all 3 free listings for today. Wait 24 hours or upgrade for unlimited listings and Bulk Mode.
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button onClick={handleUpgrade} className="w-full">Upgrade to Pro for $29/mo</Button>
          </CardFooter>
        </Card>
      )}

      <div className="w-full space-y-8">
        <div className="flex bg-muted p-1 rounded-lg w-fit mx-auto">
          <button onClick={() => setActiveTab("single")} className={`px-6 py-2 rounded-md text-sm font-medium transition-all ${activeTab === "single" ? "bg-background shadow-sm" : "hover:text-primary"}`}>Single Listing</button>
          <button onClick={() => setActiveTab("bulk")} className={`px-6 py-2 rounded-md text-sm font-medium transition-all ${activeTab === "bulk" ? "bg-background shadow-sm" : "hover:text-primary"}`}>Bulk Mode (CSV)</button>
        </div>

        {activeTab === "single" ? (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 w-full">
            {/* Left: Input Form */}
            <div className="lg:col-span-1 space-y-6">
              <form onSubmit={handleSubmit}>
                <Card>
                  <CardHeader><CardTitle>Property Details</CardTitle></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="style">Writing Voice</Label>
                      <select id="style" className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm" value={selectedStyleId} onChange={(e) => setSelectedStyleId(e.target.value)}>
                        <option value="">Default AI Voice</option>
                        {styles.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="address">Address</Label>
                      <Input id="address" placeholder="123 Maple St" value={formData.address} onChange={handleInputChange} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="flex flex-col space-y-1.5">
                        <Label htmlFor="beds">Beds</Label>
                        <Input id="beds" type="number" min="0" placeholder="3" value={formData.beds} onChange={handleInputChange} />
                      </div>
                      <div className="flex flex-col space-y-1.5">
                        <Label htmlFor="baths">Baths</Label>
                        <Input id="baths" type="number" min="0" step="0.5" placeholder="2" value={formData.baths} onChange={handleInputChange} />
                      </div>
                      <div className="flex flex-col space-y-1.5">
                        <Label htmlFor="sqft">Sq Ft</Label>
                        <Input id="sqft" type="number" min="0" placeholder="1800" value={formData.sqft} onChange={handleInputChange} />
                      </div>
                      <div className="flex flex-col space-y-1.5">
                        <Label htmlFor="price">Price</Label>
                        <Input id="price" placeholder="$450,000" value={formData.price} onChange={handleInputChange} />
                      </div>
                    </div>
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="tone">Tone</Label>
                      <select id="tone" className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm" value={formData.tone} onChange={handleInputChange}>
                        <option value="Professional">Professional</option>
                        <option value="Luxury">Luxury</option>
                        <option value="Warm &amp; Inviting">Warm &amp; Inviting</option>
                        <option value="Concise">Concise</option>
                      </select>
                    </div>
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="features">Manual Features</Label>
                      <Textarea id="features" placeholder="Pool, renovated kitchen..." value={formData.features} onChange={handleInputChange} />
                    </div>
                  </CardContent>
                  <CardFooter>
                    <Button type="submit" className="w-full" disabled={isLoading || !formData.address || isQuotaExceeded}>
                      {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                      {isLoading ? "Analyzing..." : "Generate Listing"}
                    </Button>
                  </CardFooter>
                </Card>
              </form>

              {/* Source Documents */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg flex items-center justify-between">
                    Document Locker
                    <label className="cursor-pointer hover:text-primary transition-colors">
                      <Upload className="h-5 w-5" />
                      <input type="file" accept=".pdf,.txt" className="hidden" onChange={handleFileUpload} disabled={isUploading} />
                    </label>
                  </CardTitle>
                  <CardDescription>Upload inspection reports or disclosures to find hidden value/risks.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  {isUploading && <div className="p-3 text-xs animate-pulse bg-primary/5 rounded-md"><Loader2 className="inline mr-2 h-3 w-3 animate-spin" /> Uploading...</div>}
                  {documents.length === 0 && !isUploading ? (
                    <div className="text-center py-8 text-muted-foreground text-xs border-2 border-dashed rounded-md">No documents yet.</div>
                  ) : (
                    documents.map((doc) => (
                      <div key={doc.id} className="flex items-center gap-2 p-2 rounded-md bg-muted/50 text-[10px] border group">
                        <FileText className="h-3 w-3 text-primary opacity-60" />
                        <span className="truncate flex-1 font-medium">{doc.file_name}</span>
                        {doc.metadata?.status === "ready" ? <CheckCircle2 className="h-3 w-3 text-green-500" /> : <Loader2 className="h-3 w-3 text-amber-500 animate-spin" />}
                        <button onClick={() => handleDeleteDoc(doc.id)} className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive transition-all"><Trash2 className="h-3 w-3" /></button>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>

            {/* Right: Output Console */}
            <div className="lg:col-span-2 space-y-6">
              <Card className="min-h-[600px] flex flex-col overflow-visible">
                <CardHeader className="border-b bg-muted/20 flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-xl">Inventory Intelligence</CardTitle>
                    <CardDescription>The description checked against your documents.</CardDescription>
                  </div>
                  {generatedListing && (
                    <Button variant="outline" size="sm" onClick={() => handlePrint()}>
                      <Download className="mr-2 h-4 w-4" /> Export PDF
                    </Button>
                  )}
                </CardHeader>
                <CardContent className="flex-1 p-6 flex flex-col overflow-visible">
                  {error && (
                    <div className="mb-6">
                      <Alert title="Generation Failed" message={error} />
                    </div>
                  )}
                  {!generatedListing && !isLoading ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center p-12 opacity-50">
                      <ShieldCheck className="h-16 w-16 mb-4 text-muted-foreground" />
                      <p className="text-muted-foreground max-w-sm italic text-sm">
                        Upload inspection reports and hit "Generate Listing" to create a description checked against your documents.
                      </p>
                    </div>
                  ) : (
                    <div ref={reportRef} className="p-4 print:p-8">
                      {/* Print Only Header */}
                      <div className="hidden print:block mb-8 border-b-2 border-primary pb-4 text-center">
                        <h1 className="text-3xl font-bold italic tracking-tighter">FOUNDRY REALTY</h1>
                        <p className="text-xs uppercase tracking-widest text-muted-foreground font-semibold">Verified Property Marketing Report</p>
                        <div className="mt-4 flex justify-between text-[10px] text-muted-foreground">
                          <span>Property: {formData.address}</span>
                          <span>Generated: {new Date().toLocaleString()}</span>
                        </div>
                      </div>

                      <div className="prose prose-sm dark:prose-invert max-w-none print:text-black">
                        <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]} components={{
                          p: ({ children }) => <p>{renderContentWithCitations(children)}</p>,
                          li: ({ children }) => <li>{renderContentWithCitations(children)}</li>,
                          h1: ({ children }) => <h1>{renderContentWithCitations(children)}</h1>,
                          h2: ({ children }) => <h2>{renderContentWithCitations(children)}</h2>,
                          h3: ({ children }) => <h3>{renderContentWithCitations(children)}</h3>,
                        }}>
                          {generatedListing}
                        </ReactMarkdown>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ) : (
          <div className="w-full grid grid-cols-1 lg:grid-cols-3 gap-8">
            <Card className="h-fit">
              <CardHeader>
                <CardTitle>Bulk Setup</CardTitle>
                <CardDescription>Upload a CSV of properties and map the columns.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4 rounded-lg border p-4 bg-muted/20">
                  <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Property Defaults</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="bulk-beds">Beds</Label>
                      <Input id="bulk-beds" type="number" min="0" placeholder="3" value={formData.beds} onChange={handleInputChange} />
                    </div>
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="bulk-baths">Baths</Label>
                      <Input id="bulk-baths" type="number" min="0" step="0.5" placeholder="2" value={formData.baths} onChange={handleInputChange} />
                    </div>
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="bulk-sqft">Sq Ft</Label>
                      <Input id="bulk-sqft" type="number" min="0" placeholder="1800" value={formData.sqft} onChange={handleInputChange} />
                    </div>
                    <div className="flex flex-col space-y-1.5">
                      <Label htmlFor="bulk-price">Price</Label>
                      <Input id="bulk-price" placeholder="$450,000" value={formData.price} onChange={handleInputChange} />
                    </div>
                  </div>
                  <div className="flex flex-col space-y-1.5">
                    <Label htmlFor="bulk-tone">Tone</Label>
                    <Input id="bulk-tone" placeholder="Professional" value={formData.tone} onChange={handleInputChange} />
                  </div>
                  <div className="flex flex-col space-y-1.5">
                    <Label htmlFor="bulk-features">Default Features</Label>
                    <Textarea id="bulk-features" placeholder="Pool, renovated kitchen..." value={formData.features} onChange={handleInputChange} />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>1. Upload CSV</Label>
                  <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-lg cursor-pointer bg-muted/5 hover:bg-muted/10 transition-colors">
                    <div className="flex flex-col items-center justify-center pt-5 pb-6">
                      <Upload className="w-8 h-8 mb-3 text-muted-foreground" />
                      <p className="text-sm text-muted-foreground">Click to upload CSV</p>
                    </div>
                    <input type="file" className="hidden" accept=".csv" onChange={handleCsvUpload} />
                  </label>
                  {csvData.length > 0 && (
                    <p className="text-xs text-muted-foreground">{csvData.length} rows loaded.</p>
                  )}
                </div>

                {csvHeaders.length > 0 && (
                  <>
                    <div className="space-y-2">
                      <Label>2. Map &apos;Address&apos; Column</Label>
                      <select
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                        value={mappings.address}
                        onChange={(e) => setMappings({ ...mappings, address: e.target.value })}
                      >
                        <option value="">Select column...</option>
                        {csvHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label>3. Map &apos;Price&apos; Column (optional)</Label>
                      <select
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                        value={mappings.price}
                        onChange={(e) => setMappings({ ...mappings, price: e.target.value })}
                      >
                        <option value="">Use default price above</option>
                        {csvHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label>4. Map &apos;Features&apos; Column (optional)</Label>
                      <select
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                        value={mappings.features}
                        onChange={(e) => setMappings({ ...mappings, features: e.target.value })}
                      >
                        <option value="">Use default features above</option>
                        {csvHeaders.map(h => <option key={h} value={h}>{h}</option>)}
                      </select>
                    </div>
                    <div className="space-y-2">
                      <Label>5. Writing Voice</Label>
                      <select
                        className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm"
                        value={selectedStyleId}
                        onChange={(e) => setSelectedStyleId(e.target.value)}
                      >
                        <option value="">Default AI Voice</option>
                        {styles.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                    <div className="space-y-4">
                      <Button className="w-full" onClick={startBulkGeneration} disabled={isLoading || isQuotaExceeded || !mappings.address}>
                        {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
                        {isLoading ? "Processing..." : "Start Bulk Generation"}
                      </Button>
                      {bulkResults.some(r => r.status === "completed") && (
                        <Button variant="outline" className="w-full" onClick={downloadBulkResults}>
                          <FileText className="mr-2 h-4 w-4" /> Download Results (.csv)
                        </Button>
                      )}
                    </div>
                  </>
                )}
                {bulkError && <Alert title="Bulk Mode" message={bulkError} />}
              </CardContent>
            </Card>

            <div className="lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-xl flex items-center"><List className="mr-2 h-5 w-5" /> Generation Queue ({bulkResults.length})</h3>
                {isLoading && <span className="text-sm text-muted-foreground flex items-center"><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Processing row {currentBulkIndex + 1}...</span>}
              </div>
              <div className="space-y-4 max-h-[800px] overflow-y-auto pr-2">
                {bulkResults.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 border-2 border-dashed rounded-xl text-muted-foreground bg-muted/5">
                    <FileText className="h-12 w-12 mb-4 opacity-20" />
                    <p>Upload a CSV to see the queue here.</p>
                  </div>
                ) : (
                  bulkResults.map((res, i) => (
                    <Card key={i} className={i === currentBulkIndex ? "border-primary shadow-md" : ""}>
                      <CardHeader className="py-4">
                        <div className="flex items-center justify-between">
                          <CardTitle className="text-base truncate max-w-[80%]">{res.address}</CardTitle>
                          {res.status === "completed" && <CheckCircle2 className="text-green-500 h-5 w-5" />}
                          {res.status === "processing" && <Loader2 className="text-primary h-5 w-5 animate-spin" />}
                          {res.status === "error" && <span className="text-destructive text-xs">Error</span>}
                        </div>
                      </CardHeader>
                      {res.listing && (
                        <CardContent className="pb-4 pt-0">
                          <Textarea readOnly className="h-32 text-xs bg-muted/30" value={res.listing} />
                        </CardContent>
                      )}
                    </Card>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
