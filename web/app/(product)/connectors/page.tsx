import { PageHeader } from "@/components/layout/page-header";
import { ConnectorsBoard } from "@/components/connectors/connectors-board";
import { getWorkspaceSnapshot } from "@/lib/labframe/data";

export default async function ConnectorsPage() {
  const snapshot = await getWorkspaceSnapshot();

  return (
    <>
      <PageHeader
        eyebrow="Connectors"
        title="Instrument and data source operations"
        description="Start with upload-first workflows, keep a live MQTT-style connector healthy, and expose operational sync state in one surface."
      />
      <ConnectorsBoard connectors={snapshot.connectors} />
    </>
  );
}
